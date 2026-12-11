export const DISCLOSURE_ACKNOWLEDGEMENT_KEY =
  "minecraft-map-art-disclosure-acknowledged-v1";

type DisclosureStorage = Pick<Storage, "getItem" | "setItem">;

export function shouldShowDisclosure(storage: DisclosureStorage): boolean {
  return storage.getItem(DISCLOSURE_ACKNOWLEDGEMENT_KEY) !== "true";
}

export function rememberDisclosure(storage: DisclosureStorage): void {
  storage.setItem(DISCLOSURE_ACKNOWLEDGEMENT_KEY, "true");
}
