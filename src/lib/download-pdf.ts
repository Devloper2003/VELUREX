/**
 * Client-side PDF download for the hotel's documents (GST invoice, simple
 * bill, payment receipt, POS bill, group invoice…).
 *
 * The document HTML (the same sheet the Print button uses) is rendered inside
 * a hidden same-origin iframe, captured with html2canvas at 2× scale, and
 * sliced into A4 pages by jsPDF. Everything runs in the browser — no server
 * dependency, so it works identically on Cloudflare Workers, Vercel and Docker.
 *
 * Both libraries are imported lazily so they never bloat the app's first load.
 */

const PAGE_W_MM = 210; // A4 width
const PAGE_H_MM = 297; // A4 height

async function renderOffscreen(html: string): Promise<HTMLIFrameElement> {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:820px;height:1200px;border:0;background:#fbf8f2;";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc) throw new Error("Could not prepare the document for PDF export");
  doc.open();
  doc.write(html);
  doc.close();

  // Wait for the document, then for every image (the hotel logo) to decode —
  // otherwise html2canvas snapshots placeholders.
  await new Promise<void>((resolve) => {
    if (doc.readyState === "complete") resolve();
    else iframe.onload = () => resolve();
    window.setTimeout(resolve, 1500); // belt & braces
  });
  await Promise.all(
    Array.from(doc.images).map((img) =>
      img.complete ? Promise.resolve() : new Promise<void>((resolve) => { img.onload = () => resolve(); img.onerror = () => resolve(); })
    )
  );
  await new Promise((resolve) => window.setTimeout(resolve, 150)); // paint settle
  return iframe;
}

/**
 * Download `html` (a full standalone document string) as an A4 PDF named
 * `filename`. Replaces the old text/html Blob downloads.
 */
export async function downloadHtmlAsPdf(html: string, filename: string): Promise<void> {
  const [{ jsPDF }, html2canvasMod] = await Promise.all([import("jspdf"), import("html2canvas")]);
  const html2canvas = (html2canvasMod as { default: typeof import("html2canvas").default }).default;

  const iframe = await renderOffscreen(html);
  try {
    const body = iframe.contentDocument?.body;
    if (!body) throw new Error("Could not read the rendered document");

    const canvas = await html2canvas(body, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#fbf8f2",
      logging: false,
      windowWidth: 820,
    });
    if (!canvas.width || !canvas.height) throw new Error("Could not render the document to an image");

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const totalHeightMm = (canvas.height * PAGE_W_MM) / canvas.width;
    const pageCount = Math.max(1, Math.ceil(totalHeightMm / PAGE_H_MM));

    for (let page = 0; page < pageCount; page++) {
      const sliceHeightMm = Math.min(PAGE_H_MM, totalHeightMm - page * PAGE_H_MM);
      const sliceCanvas = document.createElement("canvas");
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = Math.round((sliceHeightMm * canvas.width) / PAGE_W_MM);
      const ctx = sliceCanvas.getContext("2d");
      if (!ctx) throw new Error("Could not slice the document for PDF export");
      ctx.fillStyle = "#fbf8f2";
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(canvas, 0, -Math.round(page * PAGE_H_MM * (canvas.width / PAGE_W_MM)));
      pdf.addImage(sliceCanvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, PAGE_W_MM, (sliceCanvas.height * PAGE_W_MM) / canvas.width);
      if (page < pageCount - 1) pdf.addPage();
    }

    pdf.save(filename);
  } finally {
    iframe.remove();
  }
}
