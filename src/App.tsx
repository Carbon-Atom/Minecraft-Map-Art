import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type WheelEvent,
} from "react";
import {
  selectPaletteForMode,
  type ColorAdjustment,
  type ColorMetric,
  type MapArtMode,
  type PaletteColor,
} from "./core/colors";
import {
  type DitherMethod,
} from "./core/dither";
import { rememberDisclosure, shouldShowDisclosure } from "./core/disclosure";
import { materialsToCsv } from "./core/materials";
import type { HeightOptions } from "./core/heights";
import type { FitMode, Interpolation } from "./core/resample";
import {
  defaultPaletteVersion,
  getPaletteColors,
  getPaletteData,
  paletteDatasets,
} from "./data/palette";
import { downloadBytes } from "./exporters/nbt";
import { exportLitematic, exportSpongeSchematic } from "./exporters/structures";
import { buildMapArtStructure, countStructureMaterials } from "./exporters/map-art";

const TILE_SIZE = 128;
const MAX_TILES = 8;
const MAX_IMAGE_PIXELS = 20_000_000;
const MAX_IMAGE_SIDE = 8192;
const ALLOWED_EXTENSIONS = /\.(png|jpe?g|webp|gif|avif)$/i;

interface ProcessedImage {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  paletteIndices: Uint16Array;
  palette: readonly PaletteColor[];
  mode: MapArtMode;
  heights: Int16Array | null;
  degradedPixels: number;
  resetCount: number;
}

type WorkerResponse =
  | { type: "progress"; id: number; progress: number; stage: string }
  | {
      type: "result";
      id: number;
      width: number;
      height: number;
      mode: MapArtMode;
      pixels: ArrayBuffer;
      paletteIndices: ArrayBuffer;
      heights?: ArrayBuffer;
      degradedPixels?: number;
      resetCount?: number;
    }
  | { type: "cancelled"; id: number }
  | { type: "error"; id: number; message: string };

const DEFAULT_ADJUSTMENT: ColorAdjustment = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  gamma: 1,
  grayscale: false,
};

export default function App() {
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [fileName, setFileName] = useState("");
  const [sourceSize, setSourceSize] = useState<[number, number] | null>(null);
  const [columns, setColumns] = useState(1);
  const [rows, setRows] = useState(1);
  const [selectedVersion, setSelectedVersion] = useState(defaultPaletteVersion);
  const [versionSearch, setVersionSearch] = useState("");
  const [mapScaleLevel, setMapScaleLevel] = useState(0);
  const [mode, setMode] = useState<MapArtMode>("2d");
  const [heightOptions, setHeightOptions] = useState<HeightOptions>({
    minY: 0,
    maxY: 319,
    baselineY: 64,
    maxDrift: 16,
  });
  const [blockSelections, setBlockSelections] = useState<Record<number, string>>(
    () => getDefaultBlockSelections(getPaletteData(defaultPaletteVersion).blocks),
  );
  const [supportBlockId, setSupportBlockId] = useState("minecraft:stone");
  const [blockSearch, setBlockSearch] = useState("");
  const [fitMode, setFitMode] = useState<FitMode>("contain");
  const [interpolation, setInterpolation] = useState<Interpolation>("nearest");
  const [metric, setMetric] = useState<ColorMetric>("ciede2000");
  const [ditherMethod, setDitherMethod] = useState<DitherMethod>("none");
  const [ditherStrength, setDitherStrength] = useState(0.75);
  const [alphaThreshold, setAlphaThreshold] = useState(8);
  const [adjustment, setAdjustment] =
    useState<ColorAdjustment>(DEFAULT_ADJUSTMENT);
  const [processed, setProcessed] = useState<ProcessedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressStage, setProgressStage] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [disclosureError, setDisclosureError] = useState("");
  const [showFirstUseNotice, setShowFirstUseNotice] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showBlockPicker, setShowBlockPicker] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showTileGrid, setShowTileGrid] = useState(true);
  const [showPixelGrid, setShowPixelGrid] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const paletteData = getPaletteData(selectedVersion);
  const paletteColors = useMemo(
    () => getPaletteColors(paletteData).filter(
      (color) => Boolean(blockSelections[color.baseColorId]),
    ),
    [blockSelections, paletteData],
  );
  const blockGroups = useMemo(() => {
    const groups = new Map<number, typeof paletteData.blocks>();
    for (const block of paletteData.blocks) {
      groups.set(block.mapColorId, [...(groups.get(block.mapColorId) ?? []), block]);
    }
    return [...groups].map(([mapColorId, blocks]) => ({
      mapColorId,
      blocks,
      color: paletteData.baseColors.find((candidate) => candidate.id === mapColorId),
    })).filter((group) => group.color).sort((left, right) =>
      left.mapColorId - right.mapColorId,
    );
  }, [paletteData]);
  const filteredBlockGroups = useMemo(() => {
    const search = blockSearch.trim().toLocaleLowerCase();
    if (!search) return blockGroups;
    return blockGroups.filter((group) =>
      group.color!.name.toLocaleLowerCase().includes(search) ||
      group.blocks.some((block) =>
        `${block.name} ${block.id}`.toLocaleLowerCase().includes(search),
      ),
    );
  }, [blockGroups, blockSearch]);
  const supportBlocks = useMemo(
    () => paletteData.blocks.filter(
      (block) => !block.gravity && !block.transparent && !block.requiresSupport,
    ),
    [paletteData.blocks],
  );

  const originalCanvas = useRef<HTMLCanvasElement>(null);
  const resultCanvas = useRef<HTMLCanvasElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const taskIdRef = useRef(0);
  const processingPaletteRef = useRef<readonly PaletteColor[]>([]);
  const disclosureDialogRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null,
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [theme]);

  useEffect(() => {
    try {
      setShowFirstUseNotice(shouldShowDisclosure(window.localStorage));
    } catch {
      setDisclosureError("浏览器无法读取本地偏好设置；关闭后本次仍可继续使用。");
      setShowFirstUseNotice(true);
    }
  }, []);

  useEffect(() => {
    if (!showFirstUseNotice && !showAbout && !showGuide && !showBlockPicker) return;
    const dialog = disclosureDialogRef.current;
    if (!dialog) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      );
    dialog.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowFirstUseNotice(false);
        setShowAbout(false);
        setShowGuide(false);
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (document.activeElement === dialog) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, [showAbout, showFirstUseNotice, showGuide, showBlockPicker]);

  useEffect(() => {
    if (!image || !originalCanvas.current) return;
    const canvas = originalCanvas.current;
    const scale = Math.min(1, 640 / image.width, 420 / image.height);
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      setError("无法绘制原图预览。");
      return;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  }, [image]);

  useEffect(() => {
    if (!processed || !resultCanvas.current) return;
    const canvas = resultCanvas.current;
    canvas.width = processed.width;
    canvas.height = processed.height;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("浏览器无法显示地图预览。");
      return;
    }
    context.putImageData(
      makeImageData(processed.pixels, processed.width, processed.height),
      0,
      0,
    );

    if (showTileGrid || showPixelGrid) {
      context.save();
      context.strokeStyle = showPixelGrid
        ? "rgba(10, 15, 25, 0.25)"
        : "rgba(10, 15, 25, 0.72)";
      context.lineWidth = Math.max(1, processed.width / 1024);
      context.beginPath();
      if (showTileGrid) {
        for (let x = TILE_SIZE; x < processed.width; x += TILE_SIZE) {
          context.moveTo(x, 0);
          context.lineTo(x, processed.height);
        }
        for (let y = TILE_SIZE; y < processed.height; y += TILE_SIZE) {
          context.moveTo(0, y);
          context.lineTo(processed.width, y);
        }
      }
      if (showPixelGrid && processed.width <= 512 && processed.height <= 512) {
        for (let x = 1; x < processed.width; x += 1) {
          context.moveTo(x, 0);
          context.lineTo(x, processed.height);
        }
        for (let y = 1; y < processed.height; y += 1) {
          context.moveTo(0, y);
          context.lineTo(processed.width, y);
        }
      }
      context.stroke();
      context.restore();
    }
  }, [processed, showPixelGrid, showTileGrid]);

  useEffect(() => {
    const worker = new Worker(
      new URL("./workers/palette.worker.ts", import.meta.url),
      { type: "module" },
    );
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.id !== taskIdRef.current) return;
      if (message.type === "progress") {
        setProgress(Math.round(message.progress * 100));
        setProgressStage(message.stage);
      } else if (message.type === "result") {
        setProcessed({
          width: message.width,
          height: message.height,
          pixels: new Uint8ClampedArray(message.pixels),
          paletteIndices: new Uint16Array(message.paletteIndices),
          palette: processingPaletteRef.current,
          mode: message.mode,
          heights: message.heights ? new Int16Array(message.heights) : null,
          degradedPixels: message.degradedPixels ?? 0,
          resetCount: message.resetCount ?? 0,
        });
        setProgress(100);
        setProgressStage("完成");
        setBusy(false);
        setError("");
      } else if (message.type === "cancelled") {
        setBusy(false);
        setProgressStage("已取消");
      } else {
        setBusy(false);
        setError(message.message);
      }
    };
    worker.onerror = (event) => {
      setBusy(false);
      setError(`图像处理线程异常：${event.message || "未知错误"}`);
    };
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!image) return;
    return () => image.close();
  }, [image]);

  const loadFile = useCallback(async (file: File) => {
    const previousTaskId = taskIdRef.current;
    taskIdRef.current += 1;
    workerRef.current?.postMessage({ type: "cancel", id: previousTaskId });
    setBusy(false);
    setProgress(0);
    setProgressStage("");
    setError("");
    setNotice("");
    setProcessed(null);
    if (!ALLOWED_EXTENSIONS.test(file.name)) {
      setError("请上传 PNG、JPG、WebP、GIF 或 AVIF 图片。");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setError("文件超过 100 MB 安全上限，请先在本地缩小图片后重试。");
      return;
    }

    try {
      let bitmap = await createImageBitmap(file);
      const originalWidth = bitmap.width;
      const originalHeight = bitmap.height;
      const scale = Math.min(
        1,
        MAX_IMAGE_SIDE / originalWidth,
        MAX_IMAGE_SIDE / originalHeight,
        Math.sqrt(MAX_IMAGE_PIXELS / (originalWidth * originalHeight)),
      );
      if (scale < 1) {
        const resized = await createImageBitmap(bitmap, {
          resizeWidth: Math.max(1, Math.floor(originalWidth * scale)),
          resizeHeight: Math.max(1, Math.floor(originalHeight * scale)),
          resizeQuality: "high",
        });
        bitmap.close();
        bitmap = resized;
        setNotice(
          `原图 ${originalWidth}×${originalHeight} 超过单边 ${MAX_IMAGE_SIDE}px 或 ${Math.round(
            MAX_IMAGE_PIXELS / 1_000_000,
          )}MP 限制；已在浏览器本地降采样至 ${bitmap.width}×${bitmap.height}。`,
        );
      }
      setImage(bitmap);
      setFileName(file.name);
      setSourceSize([bitmap.width, bitmap.height]);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } catch (cause) {
      const detail =
        cause instanceof Error && cause.message
          ? `（${cause.message}）`
          : "";
      setError(
        `浏览器无法解码这张图片${detail}。请确认格式受当前浏览器支持，或另存为 PNG/JPG 后重试。`,
      );
    }
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = Array.from(event.clipboardData?.items ?? []);
      const imageItem = items.find((item) => item.type.startsWith("image/"));
      if (!imageItem) return;
      const file = imageItem.getAsFile();
      if (file) void loadFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [loadFile]);

  const runProcess = useCallback(async () => {
    if (!image || !workerRef.current) {
      setError("请先选择或粘贴一张图片。");
      return;
    }
    if (paletteColors.length === 0) {
      setError("请至少保留一种可用方块颜色后再生成预览。");
      return;
    }
    const id = taskIdRef.current + 1;
    taskIdRef.current = id;
    setBusy(true);
    setProgress(0);
    setProgressStage("准备图片");
    setError("");
    processingPaletteRef.current = selectPaletteForMode(paletteColors, mode);
    try {
      const bitmapCopy = await createImageBitmap(image);
      workerRef.current.postMessage(
        {
          type: "process",
          id,
          bitmap: bitmapCopy,
          width: columns * TILE_SIZE,
          height: rows * TILE_SIZE,
          mode,
          fitMode,
          interpolation,
          metric,
          alphaThreshold,
          palette: paletteColors,
          adjustment,
          ditherMethod,
          ditherStrength,
          heightOptions,
        },
        [bitmapCopy],
      );
    } catch (cause) {
      setBusy(false);
      setError(
        cause instanceof Error
          ? `无法开始处理：${cause.message}`
          : "无法开始处理图片。",
      );
    }
  }, [
    adjustment,
    alphaThreshold,
    columns,
    ditherMethod,
    ditherStrength,
    fitMode,
    heightOptions,
    image,
    interpolation,
    metric,
    mode,
    paletteColors,
    rows,
  ]);

  const cancelProcess = () => {
    if (!busy) return;
    workerRef.current?.postMessage({ type: "cancel", id: taskIdRef.current });
  };

  const acceptFile = (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (file) void loadFile(file);
  };

  const updateAdjustment = <Key extends keyof ColorAdjustment>(
    key: Key,
    value: ColorAdjustment[Key],
  ) => {
    setAdjustment((current) => ({ ...current, [key]: value }));
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setZoom((current) =>
      Math.min(8, Math.max(0.25, current * (event.deltaY < 0 ? 1.15 : 0.87))),
    );
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.panX + event.clientX - dragRef.current.x,
      y: dragRef.current.panY + event.clientY - dragRef.current.y,
    });
  };

  const resetTransform = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const processedPalette = processed?.palette ?? selectPaletteForMode(paletteColors, mode);
  const structureResult = useMemo(() => {
    if (!processed) return { structure: null, error: "" };
    try {
      return {
        structure: buildMapArtStructure({
          width: processed.width,
          height: processed.height,
          mode: processed.mode,
          paletteIndices: processed.paletteIndices,
          palette: processedPalette,
          blocks: paletteData.blocks,
          blockSelections,
          supportBlockId,
          mapScaleLevel,
          dataVersion: paletteData.dataVersion,
          ...(processed.heights ? { heights: processed.heights } : {}),
          name: fileName || "Minecraft Map Art",
        }),
        error: "",
      };
    } catch (cause) {
      return {
        structure: null,
        error: cause instanceof Error ? cause.message : "结构数据生成失败",
      };
    }
  }, [mapScaleLevel, blockSelections, fileName, mode, paletteData, processed, processedPalette, supportBlockId]);
  const materialSummary = useMemo(
    () => structureResult.structure
      ? countStructureMaterials(structureResult.structure, paletteData.blocks)
      : null,
    [paletteData.blocks, structureResult.structure],
  );

  const downloadMaterials = () => {
    if (!materialSummary || materialSummary.materials.length === 0) return;
    try {
      const csv = new TextEncoder().encode(
        materialsToCsv(materialSummary.materials),
      );
      downloadBytes("minecraft-map-art-materials.csv", csv, "text/csv;charset=utf-8");
    } catch (cause) {
      setError(
        cause instanceof Error ? `无法下载材料清单：${cause.message}` : "无法下载材料清单。",
      );
    }
  };

  const downloadStructure = async (format: "litematic" | "schem") => {
    const structure = structureResult.structure;
    if (!structure || !processed) return;
    setExporting(true);
    setError("");
    try {
      const bytes = format === "litematic"
        ? await exportLitematic(structure)
        : await exportSpongeSchematic(structure);
      const dimensions = `${structure.width}x${structure.length}x${structure.height}`;
      const extension = format === "litematic" ? "litematic" : "schem";
      downloadBytes(
        `minecraft-map-art-${selectedVersion}-${processed.mode}-${dimensions}.${extension}`,
        bytes,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? `结构文件生成失败：${cause.message}`
          : "结构文件生成失败。",
      );
    } finally {
      setExporting(false);
    }
  };

  const rememberAndCloseDisclosure = () => {
    try {
      rememberDisclosure(window.localStorage);
      setShowFirstUseNotice(false);
      setDisclosureError("");
    } catch {
      setDisclosureError("无法保存此选择。你仍可暂时关闭提示，本次继续使用。");
    }
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">▦</div>
          <div>
            <p className="eyebrow">Minecraft Java · 地图画</p>
            <h1>Minecraft Map Art</h1>
          </div>
        </div>
        <div className="topbar-actions">
          <span className="local-badge"><span /> 图片仅在本地处理</span>
          <button className="small-button" type="button" onClick={() => setShowGuide(true)}>
            使用说明
          </button>
          <button className="small-button" type="button" onClick={() => setShowAbout(true)}>
            关于
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={() => setTheme((value) => (value === "dark" ? "light" : "dark"))}
            aria-label={theme === "dark" ? "切换浅色主题" : "切换深色主题"}
          >
            {theme === "dark" ? "☼" : "☾"}
          </button>
        </div>
      </header>

      <section className="notice-banner" aria-label="项目说明">
        <span className="notice-icon" aria-hidden="true">!</span>
        <p>
          <strong>非官方玩家工具</strong>
          <span>图片只在本地处理。</span>
        </p>
      </section>

      <div className="workspace">
        <aside className="control-panel">
          <section className="panel-section">
            <div className="section-heading">
              <div><h2>导入图片</h2><p>图片不会离开你的设备</p></div>
            </div>
            <label
              className={`upload-zone ${dragging ? "is-dragging" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                acceptFile(event.dataTransfer.files);
              }}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                onChange={(event) => {
                  acceptFile(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
              />
              <span className="upload-icon" aria-hidden="true">↑</span>
              <strong>{fileName || "拖放图片到这里"}</strong>
              <span>或点击选择 · 也可直接粘贴</span>
              <small>PNG / JPG / WebP / GIF 首帧 / AVIF · 最大 100 MB</small>
            </label>
            {sourceSize && (
              <p className="microcopy">
                当前尺寸 {sourceSize[0]} × {sourceSize[1]} px
              </p>
            )}
            {notice && <p className="inline-notice">{notice}</p>}
          </section>

          <section className="panel-section">
            <div className="section-heading">
              <div><h2>画布尺寸</h2><p>每张地图为 128 × 128 像素</p></div>
            </div>
            <div className="dimension-row">
              <label>横向地图
                <select value={columns} onChange={(event) => setColumns(Number(event.target.value))}>
                  {Array.from({ length: MAX_TILES }, (_, index) => index + 1).map((value) =>
                    <option key={value} value={value}>{value} 张</option>,
                  )}
                </select>
              </label>
              <span className="dimension-times">×</span>
              <label>纵向地图
                <select value={rows} onChange={(event) => setRows(Number(event.target.value))}>
                  {Array.from({ length: MAX_TILES }, (_, index) => index + 1).map((value) =>
                    <option key={value} value={value}>{value} 张</option>,
                  )}
                </select>
              </label>
            </div>
            <div className="dimension-summary">
              <span>输出画布</span>
              <strong>{columns * TILE_SIZE} × {rows * TILE_SIZE}</strong>
              <span>{columns * rows} 张地图</span>
            </div>
            <label className="full-label">地图缩放等级
              <select value={mapScaleLevel} onChange={(event) => setMapScaleLevel(Number(event.target.value))}>
                {[0, 1, 2, 3, 4].map((level) =>
                  <option key={level} value={level}>等级 {level} · 每格 {2 ** level} × {2 ** level} 个方块</option>,
                )}
              </select>
            </label>
            <p className="field-help">等级 0 每格对应 1×1 个方块，等级越高地图覆盖范围越大。本工具按范围扩展结构占地，但不会模拟游戏如何对区域取色；等级越高，结构也越大。</p>
            <div className="field-grid">
              <label>图像处理
                <select value={fitMode} onChange={(event) => setFitMode(event.target.value as FitMode)}>
                  <option value="contain">适应（留空透明）</option>
                  <option value="cover">裁切（居中）</option>
                  <option value="stretch">拉伸填满</option>
                </select>
              </label>
              <label>缩放算法
                <select value={interpolation} onChange={(event) => setInterpolation(event.target.value as Interpolation)}>
                  <option value="nearest">最近邻 · 保留硬边（像素画）</option>
                  <option value="bilinear">双线性 · 边缘较平滑</option>
                  <option value="lanczos">Lanczos 3 · 照片缩小时可试</option>
                </select>
              </label>
            </div>
          </section>

          <section className="panel-section">
            <div className="section-heading">
              <div><h2>图像调整</h2><p>调整后再匹配地图色</p></div>
            </div>
            <Slider label="亮度" value={adjustment.brightness} min={-100} max={100}
              onChange={(value) => updateAdjustment("brightness", value)} />
            <Slider label="对比度" value={adjustment.contrast} min={-100} max={100}
              onChange={(value) => updateAdjustment("contrast", value)} />
            <Slider label="饱和度" value={adjustment.saturation} min={-100} max={100}
              onChange={(value) => updateAdjustment("saturation", value)} />
            <Slider label="中间亮度（Gamma）" value={adjustment.gamma} min={0.2} max={2.2} step={0.1}
              display={adjustment.gamma.toFixed(1)}
              onChange={(value) => updateAdjustment("gamma", value)} />
            <label className="toggle-row">
              <span><strong>转为灰度</strong><small>使用感知距离做色彩匹配</small></span>
              <input type="checkbox" checked={adjustment.grayscale}
                onChange={(event) => updateAdjustment("grayscale", event.target.checked)} />
            </label>
          </section>

          <section className="panel-section">
            <div className="section-heading">
              <div><h2>颜色匹配</h2><p>使用候选调色板，不代表可用方块</p></div>
            </div>
            <label className="full-label">颜色匹配方式
              <select value={metric} onChange={(event) => setMetric(event.target.value as ColorMetric)}>
                <option value="ciede2000">按人眼感受比较颜色（推荐）</option>
                <option value="weighted-rgb">按红绿蓝数值比较（较快）</option>
              </select>
            </label>
            <Slider label="透明阈值" value={alphaThreshold} min={0} max={255}
              display={`${alphaThreshold} / 255`}
              onChange={setAlphaThreshold} />
            <p className="field-help">透明度不高于阈值的区域会留空；边缘空洞过多时可降低阈值。颜色匹配是近似结果。</p>
            <div className="version-card">
              <label className="full-label" htmlFor="target-version">目标 Java 版本</label>
              <input className="block-search" type="search" value={versionSearch}
                onChange={(event) => setVersionSearch(event.target.value)}
                placeholder="搜索版本，例如 1.20 或 26.1" aria-label="搜索 Java 版本" />
              <select id="target-version" value={selectedVersion}
                onChange={(event) => setSelectedVersion(event.target.value)}>
                {paletteDatasets.map(({ version }) =>
                  (version.toLocaleLowerCase().includes(versionSearch.trim().toLocaleLowerCase()) ||
                    version === selectedVersion) &&
                  <option key={version} value={version}>Java {version}</option>,
                )}
              </select>
              <strong>Java {selectedVersion}（DataVersion {paletteData.dataVersion}）</strong>
              <div>
                <span className="status-dot" />
                输出版本元数据随选择变化 · 尚未游戏内验证
              </div>
              <small>{new Set(paletteData.blocks.map((block) => block.mapColorId)).size} 组有方块候选的地图色；未映射的生物群系色/液体色已排除。</small>
              <small>色表历史范围：{paletteData.mapColorRange}。这里只按已查到的基础色增量筛选；方块状态和准确渲染尚未逐版本核验，不代表兼容保证。</small>
            </div>
          </section>

          <section className="panel-section">
            <div className="section-heading">
              <div><h2>模式与抖动</h2><p>可切换平面或阶梯结构</p></div>
            </div>
            <label className="full-label">生成模式
              <select value={mode} onChange={(event) => setMode(event.target.value as MapArtMode)}>
                <option value="2d">2D 平面：每个像素一层</option>
                <option value="3d">3D 阶梯：按地图色明暗起伏</option>
              </select>
            </label>
            {mode === "3d" && (
              <div className="height-settings">
                <p className="field-help">3D 高度使用色档尝试形成阶梯；超出设置的像素会被压回边界。</p>
                <div className="height-inputs">
                  <NumberField label="最低高度" value={heightOptions.minY}
                    onChange={(value) => setHeightOptions((current) => ({ ...current, minY: value }))} />
                  <NumberField label="最高高度" value={heightOptions.maxY}
                    onChange={(value) => setHeightOptions((current) => ({ ...current, maxY: value }))} />
                  <NumberField label="起始高度" value={heightOptions.baselineY}
                    onChange={(value) => setHeightOptions((current) => ({ ...current, baselineY: value }))} />
                  <NumberField label="最大累计坡度" value={heightOptions.maxDrift} min={1}
                    onChange={(value) => setHeightOptions((current) => ({ ...current, maxDrift: value }))} />
                </div>
                {processed?.mode === "3d" && (
                  <p className={`height-report ${processed.degradedPixels > 0 ? "has-degradation" : ""}`}>
                    当前结果有 {processed.degradedPixels} 个像素未能达到目标色档；高度重置 {processed.resetCount} 次。
                  </p>
                )}
              </div>
            )}
            <label className="full-label">抖动算法
              <select value={ditherMethod} onChange={(event) => setDitherMethod(event.target.value as DitherMethod)}>
                <option value="none">无</option>
                <option value="floyd-steinberg">自然颗粒（Floyd–Steinberg）</option>
                <option value="atkinson">疏一些的颗粒（Atkinson）</option>
                <option value="bayer">规则点阵（Bayer）</option>
              </select>
            </label>
            {ditherMethod !== "none" && (
              <Slider label="纹理强度" value={ditherStrength} min={0} max={1} step={0.05}
                display={`${Math.round(ditherStrength * 100)}%`}
                onChange={setDitherStrength} />
            )}
          </section>

          <section className="panel-section">
            <div className="section-heading">
              <div><h2>方块与材料</h2><p>可为每种地图颜色选择用料</p></div>
            </div>
            <div className="unavailable-card">
              <strong>地图颜色方块选择</strong>
              <span>每种颜色可指定一个方块或设为不使用。切换颜色可用范围后，请重新生成预览；候选映射需要你在游戏内测试。</span>
            </div>
            <label className="full-label support-block-select">重力方块下方的支撑方块
              <select value={supportBlockId} onChange={(event) => setSupportBlockId(event.target.value)}>
                {supportBlocks.map((block) =>
                  <option key={block.id} value={block.id}>{block.name} · {block.id}</option>,
                )}
              </select>
            </label>
            <div className="block-picker-launch">
              <div>
                <strong>地图颜色方块</strong>
                <span>{Object.values(blockSelections).filter(Boolean).length} 种颜色已选择方块</span>
              </div>
              <button className="small-button" type="button"
                onClick={() => setShowBlockPicker(true)}>
                选择方块
              </button>
            </div>
            <div className="material-summary" aria-live="polite">
              <div className="material-heading">
                <strong>材料清单</strong>
                <button className="small-button" type="button"
                  disabled={!materialSummary || materialSummary.materials.length === 0}
                  onClick={downloadMaterials}>导出 CSV</button>
              </div>
              {materialSummary ? (
                <>
                  <p>结构共 {materialSummary.materials.reduce((sum, item) => sum + item.count, 0).toLocaleString("zh-CN")} 个非空气方块；包含实际添加的支撑方块。</p>
                  <ul className="material-list">
                    {materialSummary.materials.map((material) => (
                      <li key={`${material.id}:${material.isSupport ? "support" : "image"}`}>
                        <span>{material.name}<small>{material.isSupport ? "支撑方块" : "画面方块"} · {material.id}</small></span>
                        <strong>{material.count.toLocaleString("zh-CN")}</strong>
                      </li>
                    ))}
                  </ul>
                </>
              ) : processed ? (
                <p>{structureResult.error}；无法统计或导出结构。</p>
              ) : (
                <p>生成预览后统计画面方块和实际添加的重力支撑方块。</p>
              )}
            </div>
            <div className="structure-export">
              <strong>结构文件{structureResult.structure
                ? ` · ${structureResult.structure.width}×${structureResult.structure.length}×${structureResult.structure.height}`
                : ""}</strong>
              {processed && processed.mode !== mode &&
                <p>当前结果是 {processed.mode.toUpperCase()}；切换到 {mode.toUpperCase()} 后请重新生成预览再导出。</p>}
              <div className="export-actions">
                <button className="small-button" type="button"
                  disabled={!structureResult.structure || exporting || processed?.mode !== mode}
                  onClick={() => void downloadStructure("litematic")}>.litematic</button>
                <button className="small-button" type="button"
                  disabled={!structureResult.structure || exporting || processed?.mode !== mode}
                  onClick={() => void downloadStructure("schem")}>Sponge .schem</button>
              </div>
              {exporting && <p role="status" aria-live="polite">正在生成并压缩结构文件，请稍候…</p>}
              <p>Litematic 和 Sponge v3 都能导出。重力方块下会加支撑；导入前记得备份。</p>
            </div>
          </section>

          <div className="action-area">
            {error && <p className="error-message" role="alert">{error}</p>}
            {busy && (
              <div className="progress-wrap" aria-live="polite">
                <div className="progress-label"><span>{progressStage}</span><span>{progress}%</span></div>
                <progress value={progress} max={100} />
              </div>
            )}
            {busy ? (
              <button className="primary-button cancel-button" type="button" onClick={cancelProcess}>取消处理</button>
            ) : (
              <button className="primary-button" type="button" onClick={() => void runProcess()}>
                {processed ? "重新生成" : "生成"}
              </button>
            )}
          </div>
        </aside>

        <section className="preview-panel">
          <div className="preview-heading">
            <div>
              <p className="eyebrow">生成结果</p>
              <h2>预览画布</h2>
            </div>
            <div className="preview-tools">
              <label className="check-control"><input type="checkbox" checked={showTileGrid} onChange={(event) => setShowTileGrid(event.target.checked)} />地图分区</label>
              <label className="check-control"><input type="checkbox" checked={showPixelGrid} onChange={(event) => setShowPixelGrid(event.target.checked)} />像素网格</label>
              <button className="small-button" type="button" onClick={resetTransform}>重置视图</button>
            </div>
          </div>

          <div className="canvas-stage"
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => { dragRef.current = null; }}
            onPointerCancel={() => { dragRef.current = null; }}
            aria-label="可滚轮缩放、拖动平移的地图预览"
          >
            <div className="empty-state" hidden={Boolean(processed)}>
              <div className="empty-art" aria-hidden="true"><span>▧</span><i>+</i><span>▦</span></div>
              <h3>{image ? "可以生成了" : "传张图试试"}</h3>
              <p>{image ? "调好参数，点生成。透明区域会显示成棋盘格。" : "上传、拖进来，或者粘贴图片都行。"}</p>
              <span className="empty-hint">滚轮缩放 · 拖动平移</span>
            </div>
            <div
              className="preview-transform"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
              hidden={!processed}
            >
              <canvas ref={resultCanvas} className="pixel-canvas" />
            </div>
          </div>

          <div className="preview-footer">
            <span>{processed ? `${processed.width} × ${processed.height} px` : "尚无预览"}</span>
            <span>{processed ? `缩放 ${Math.round(zoom * 100)}% · ${processedPalette.length} 个候选色 · ${processed.mode.toUpperCase()}` : "预览采用地图像素配色"}</span>
          </div>

          <div className="comparison-grid">
            <div className="comparison-card">
              <div className="comparison-title"><span>原图</span><span>{sourceSize ? `${sourceSize[0]} × ${sourceSize[1]}` : "等待图片"}</span></div>
              <div className="comparison-canvas">{image ? <canvas ref={originalCanvas} /> : <span>上传后显示原图</span>}</div>
            </div>
            <div className="comparison-card">
              <div className="comparison-title"><span>地图色结果</span><span>{processed ? "已完成" : "等待生成"}</span></div>
              <div className="comparison-canvas">
                {processed ? <canvas
                  width={processed.width}
                  height={processed.height}
                  className="small-result"
                  ref={(canvas) => {
                    if (!canvas) return;
                    const context = canvas.getContext("2d");
                    if (context) context.putImageData(makeImageData(processed.pixels, processed.width, processed.height), 0, 0);
                  }}
                /> : <span>生成后显示匹配结果</span>}
              </div>
            </div>
          </div>

          <div className="validation-note">
            <span aria-hidden="true">ⓘ</span>
            <p><strong>版本数据说明</strong>　当前目标为 Java {selectedVersion}（DataVersion {paletteData.dataVersion}）。MapColor 增量范围为 {paletteData.mapColorRange}：{paletteData.mapColorChange} 此范围来自 Wiki 历史记录推断，并非逐版本客户端 registry 导出；方块状态、实际颜色和结构兼容仍需测试。结构文件请先在备份后的测试世界试导入。</p>
          </div>
        </section>
      </div>
      <footer className="page-footer">
        <span>图片在浏览器本地处理，不会上传。</span>
        <span>本工具与 Mojang Studios / Microsoft 无隶属或授权关系。</span>
      </footer>

      {(showFirstUseNotice || showAbout || showGuide || showBlockPicker) && (
        <div className="disclosure-backdrop">
          <section
            ref={disclosureDialogRef}
            className="disclosure-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="disclosure-title"
            tabIndex={-1}
          >
            <header className="disclosure-header">
              <div>
                <p className="eyebrow">{showBlockPicker ? "方块与颜色" : showAbout ? "项目说明" : showGuide ? "新手指南" : "首次使用提醒"}</p>
                <h2 id="disclosure-title">
                  {showBlockPicker ? "选择地图颜色方块" : showAbout ? "关于" : showGuide ? "使用说明" : "使用前"}
                </h2>
              </div>
              <button
                className="icon-button"
                type="button"
                aria-label={showBlockPicker ? "关闭方块选择" : showAbout ? "关闭关于" : showGuide ? "关闭使用说明" : "关闭首次使用提醒"}
                onClick={() => {
                  setShowAbout(false);
                  setShowGuide(false);
                  setShowFirstUseNotice(false);
                  setShowBlockPicker(false);
                }}
              >
                ×
              </button>
            </header>

            {showGuide ? (
              <div className="disclosure-content user-guide">
                <p>第一次用的话，先保持默认设置。看过预览再决定要不要导出。</p>
                <h3>快速开始</h3>
                <ol>
                  <li>点击左侧图片框选择图片，也可以把图片拖进去或粘贴。图片只在本机浏览器处理。</li>
                  <li>选择地图尺寸。1 张地图是 128 × 128 格；横向或纵向增加地图数量，会按相同方向扩大画布。</li>
                  <li>保留默认选项，点“生成”。右侧看结果，下面能对比原图。</li>
                  <li>左侧能看材料、导出 CSV；要结构文件就选 Litematic 或 Sponge。没在游戏里实测过。</li>
                  <li>把文件导入游戏或相关工具前，先备份存档，并在可丢弃的测试世界检查方向、方块和实际地图效果。</li>
                </ol>
                <h3>尺寸和图片怎么摆放</h3>
                <ul>
                  <li><strong>横向/纵向地图：</strong>每张地图 128 × 128 格。数量越多，图案越大、材料也越多。</li>
                  <li><strong>地图缩放等级：</strong>可选原版地图的 0–4 级。等级 0 每个地图像素对应 1×1 个方块，等级 4 对应 16×16 个方块。本工具只按这个范围扩展结构，不模拟游戏对区域颜色的实际取样与汇总；高等级会增加结构尺寸。</li>
                  <li><strong>适应：</strong>完整显示图片，长宽比例不一致时空出的区域透明；通常适合不想裁图的情况。</li>
                  <li><strong>裁切：</strong>填满画布但会裁掉图片边缘；适合不需要保留边缘内容的图片。</li>
                  <li><strong>拉伸：</strong>填满画布且不裁切，但可能把人物或图案拉宽、压扁。</li>
                  <li><strong>缩放算法：</strong>最近邻会保留硬朗像素边缘，适合像素画；双线性/Lanczos 会让缩小的照片较平滑。拿不准时选“最近邻”或保持默认。</li>
                </ul>
                <h3>图像调整和颜色</h3>
                <ul>
                  <li><strong>亮度/对比度/饱和度：</strong>调整预览前的图片观感。建议先生成一次，只有结果太暗、太灰或反差不足时再小幅调整并重新生成。</li>
                  <li><strong>Gamma：</strong>调整中间亮度；不熟悉时保持默认值。</li>
                  <li><strong>转为灰度：</strong>忽略颜色，只按明暗匹配。</li>
                  <li><strong>颜色匹配方式：</strong>“按人眼感受比较颜色（推荐）”更接近人眼对颜色差异的感受；“按红绿蓝数值比较”计算更简单、通常更快。一般保持推荐选项。</li>
                  <li><strong>透明阈值：</strong>透明度不高于阈值的图片区域会变成空白。图片边缘出现不想要的空洞时，可降低阈值。</li>
                </ul>
                <h3>版本、平面模式和抖动</h3>
                <ul>
                  <li><strong>目标 Java 版本：</strong>搜索并选择正式版本；它决定文件写入的 DataVersion。颜色基础组按 Wiki 记录的历史新增范围筛选，但不是逐版本客户端数据导出，方块状态和兼容性仍需测试。</li>
                  <li><strong>2D / 3D：</strong>2D 每个像素放在同一层；3D 按地图色明暗尝试生成高低阶梯。3D 结果受高度范围和游戏地图规则影响，需在测试世界核对。</li>
                  <li><strong>抖动：</strong>通过相邻色点形成视觉上的混色效果。无抖动图案更整齐；Floyd–Steinberg 和 Atkinson 通常适合照片；Bayer 会形成规律纹理。它们是不同的近似方法，不保证游戏里完全还原原图。初次使用建议选“无”，不满意再比较。</li>
                </ul>
                <h3>预览、清单和文件</h3>
                <ul>
                  <li>右侧预览可用滚轮缩放、拖动平移；“地图分区”显示每张地图边界，“像素网格”显示每格边界，“重置视图”恢复缩放和位置。</li>
                  <li><strong>CSV：</strong>可用表格软件打开的材料数量清单，不是游戏结构文件。</li>
                  <li><strong>.litematic：</strong>供 Litematica 等工具使用的结构文件。</li>
                  <li><strong>Sponge .schem：</strong>供支持 Sponge v3 的结构工具使用。不同游戏版本、模组或工具支持情况可能不同。</li>
                </ul>
                <p>更多细节见 GitHub 上的项目文档。</p>
                <button className="primary-button" type="button" onClick={() => setShowGuide(false)}>
                  返回工具
                </button>
              </div>
            ) : showBlockPicker ? (
              <div className="disclosure-content block-picker-content">
                <div className="block-modal-toolbar">
                  <label className="block-modal-search">
                    <span>搜索颜色或方块</span>
                    <input className="block-search" type="search" autoFocus value={blockSearch}
                      onChange={(event) => setBlockSearch(event.target.value)}
                      placeholder="输入颜色名、方块名或 ID" />
                  </label>
                  <button className="small-button" type="button"
                    onClick={() => setBlockSelections(getDefaultBlockSelections(paletteData.blocks))}>
                    恢复默认
                  </button>
                </div>
                <p className="block-modal-hint">点选一种方块作为该颜色的材料；选“不使用”可排除这个颜色。</p>
                <div className="block-picker-list block-modal-list">
                  {filteredBlockGroups.map((group) => (
                    <section className="block-choice" key={group.mapColorId}>
                      <div className="block-color-info">
                        <span className="block-color-swatch"
                          style={{ backgroundColor: `rgb(${group.color!.baseRGB.join(",")})` }}
                          aria-hidden="true" />
                        <span>
                          <strong>{group.color!.name}</strong>
                          <small>{group.color!.baseRGB.join(", ")}</small>
                        </span>
                      </div>
                      <div className="block-candidates" aria-label={`${group.color!.name} 可选方块`}>
                        {group.blocks.map((block) => (
                          <button
                            className={`candidate-block ${blockSelections[group.mapColorId] === block.id ? "is-selected" : ""}`}
                            type="button"
                            key={block.id}
                            aria-pressed={blockSelections[group.mapColorId] === block.id}
                            onClick={() => setBlockSelections((current) => ({
                              ...current,
                              [group.mapColorId]: block.id,
                            }))}
                          >
                            <span className="candidate-block-swatch"
                              style={{ backgroundColor: `rgb(${group.color!.baseRGB.join(",")})` }}
                              aria-hidden="true" />
                            <span>{block.name}{block.gravity ? " · 重力" : ""}</span>
                          </button>
                        ))}
                        <button
                          className={`candidate-block candidate-none ${!blockSelections[group.mapColorId] ? "is-selected" : ""}`}
                          type="button"
                          aria-pressed={!blockSelections[group.mapColorId]}
                          onClick={() => setBlockSelections((current) => ({
                            ...current,
                            [group.mapColorId]: "",
                          }))}
                        >
                          不使用
                        </button>
                      </div>
                    </section>
                  ))}
                  {filteredBlockGroups.length === 0 && (
                    <p className="block-search-empty">没有找到匹配的颜色或方块。</p>
                  )}
                </div>
                <button className="primary-button block-picker-done" type="button"
                  onClick={() => setShowBlockPicker(false)}>
                  完成
                </button>
              </div>
            ) : showAbout ? (
              <div className="disclosure-content">
                <p>
                  Minecraft Map Art 是我自己做的浏览器地图画工具。自己做图时找不到顺手的，就用 AI 搓了一个，凑合用。
                </p>
                <p>这是非官方工具，和 Mojang、Microsoft 没关系。图片只在浏览器本地处理，不会上传。</p>
                <p>没在游戏里实测过，导入前记得备份，炸了别怪我。</p>
                <p>颜色数据参考 Minecraft Wiki，兼容性待测试。</p>
                <p>详细来源、隐私和使用说明见 GitHub 项目文档。</p>
                <button className="primary-button" type="button" onClick={() => setShowAbout(false)}>
                  返回工具
                </button>
              </div>
            ) : (
              <div className="disclosure-content">
                <p>
                  没在游戏里实测过，导入前记得备份，炸了别怪我。
                </p>
                <p><strong>这是玩家自己做的非官方工具。</strong></p>
                {disclosureError && <p className="error-message" role="alert">{disclosureError}</p>}
                <div className="disclosure-actions">
                  <button className="primary-button" type="button" onClick={rememberAndCloseDisclosure}>
                    我已知晓，记住选择
                  </button>
                  <button
                    className="small-button"
                    type="button"
                    onClick={() => setShowFirstUseNotice(false)}
                  >
                    暂时关闭（下次仍提醒）
                  </button>
                  <button className="small-button" type="button" onClick={() => setShowAbout(true)}>
                    关于
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function makeImageData(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): ImageData {
  const data = new Uint8ClampedArray(pixels.length);
  data.set(pixels);
  return new ImageData(data, width, height);
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="slider-control">
      <span><span>{label}</span><strong>{display ?? value}</strong></span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="number-field">
      {label}
      <input type="number" value={value} min={min}
        onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function getDefaultBlockSelections(
  blocks: readonly { mapColorId: number; id: string; gravity: boolean }[],
): Record<number, string> {
  const selections: Record<number, string> = {};
  for (const block of blocks) {
    if (selections[block.mapColorId] || block.gravity) continue;
    selections[block.mapColorId] = block.id;
  }
  return selections;
}
