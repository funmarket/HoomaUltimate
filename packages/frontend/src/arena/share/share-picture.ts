/**
 * Turns the drawn card into a picture file. A drawing loses the page's styles, photos and fonts
 * once it leaves the page, so all three travel inside it.
 */
const asData = async (address: string) => {
  const blob = await (await fetch(address)).blob();
  return new Promise<string>((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(blob);
  });
};

const INK = ["font-family", "font-weight", "font-style", "text-anchor", "paint-order"] as const;

/** A stylesheet from another site keeps its rules to itself. */
const readable = (sheet: CSSStyleSheet): Iterable<CSSRule> => {
  try {
    return sheet.cssRules;
  } catch {
    return [];
  }
};

/** The poster's own typeface, read from the stylesheet that names it. */
async function typeface() {
  for (const sheet of document.styleSheets) {
    for (const rule of readable(sheet)) {
      if (!(rule instanceof CSSFontFaceRule) || !/Poppins/.test(rule.cssText)) continue;
      const source = /url\("?([^")]+)"?\)/.exec(rule.cssText)?.[1];
      if (!source) continue;
      const data = await asData(new URL(source, sheet.href ?? document.baseURI).href);
      return `@font-face{font-family:Poppins;font-weight:900;font-style:italic;src:url(${data})}`;
    }
  }
  return "";
}

async function picture(card: HTMLElement): Promise<Blob> {
  const drawn = card.querySelector("svg.challenge-poster");
  if (!drawn) throw new Error("There is no picture to save");
  const copy = drawn.cloneNode(true) as SVGSVGElement;
  const { width, height } = (drawn as SVGSVGElement).viewBox.baseVal;
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  const words = drawn.querySelectorAll("text");
  copy.querySelectorAll("text").forEach((word, index) => {
    const style = getComputedStyle(words[index]!);
    for (const one of INK) word.style.setProperty(one, style.getPropertyValue(one));
  });
  // A photo another site will not hand over is left out; the rest of the picture still saves.
  for (const photo of copy.querySelectorAll("image"))
    await asData(photo.getAttribute("href")!).then(
      (data) => photo.setAttribute("href", data),
      () => photo.remove(),
    );
  const fonts = document.createElementNS("http://www.w3.org/2000/svg", "style");
  fonts.textContent = await typeface();
  copy.prepend(fonts);

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    new XMLSerializer().serializeToString(copy),
  )}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  return new Promise((done, failed) =>
    canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("No picture"))), "image/png"),
  );
}

const NAME = "hooma-arena.png";

export async function savePicture(card: HTMLElement) {
  const address = URL.createObjectURL(await picture(card));
  const link = document.createElement("a");
  link.href = address;
  link.download = NAME;
  link.click();
  URL.revokeObjectURL(address);
}

/** The phone's own list of apps, with the picture when it takes files. */
export async function sharePicture(card: HTMLElement, text: string, url: string) {
  if (!navigator.share) throw new Error("No share list on this device");
  const file = await picture(card).then(
    (blob) => new File([blob], NAME, { type: "image/png" }),
    () => null,
  );
  const files = file && navigator.canShare?.({ files: [file] }) ? { files: [file] } : {};
  await navigator.share({ text, url, ...files });
}
