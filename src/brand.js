const japanese = /^ja(?:-|$)/i.test(globalThis.navigator?.language || "");
export const brandLocale = japanese ? "ja" : "zh-CN";
export const localName = japanese ? "花見" : "花见";
export const brandName = "OfferBloom · " + localName;
