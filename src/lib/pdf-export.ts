/**
 * PDF 匯出（純前端）：
 * 把報告容器內的每個 .pdf-block 區塊用 html2canvas-pro 轉成圖片，
 * 依 A4 高度自動分頁後塞進 jsPDF；區塊本身比一頁還高時，直接把
 * 畫布切成好幾段分別貼到連續頁面（而不是整塊縮小塞進一頁，避免字變得極小）。
 *
 * 為什麼用 DOM 轉圖而不是 jsPDF 直接畫文字：
 * jsPDF 內建字型不支援中文，嵌入 CJK 字型檔要多載 10MB+；
 * 轉圖走瀏覽器字型，中文排版所見即所得。
 * （html2canvas-pro 支援 Tailwind v4 的 oklch 色彩，原版 html2canvas 不支援）
 *
 * 轉圖後連結（Google Maps／票券搜尋）會變成純圖像、點不動，
 * 所以另外在轉圖前記錄每個 <a> 相對區塊的位置比例，圖片貼上頁面後
 * 用 jsPDF 的 link() 在對應座標疊一層可點擊的連結熱區。
 */

interface LinkRect {
  url: string;
  xFrac: number;
  yFrac: number;
  wFrac: number;
  hFrac: number;
}

function collectLinks(block: HTMLElement): LinkRect[] {
  const blockRect = block.getBoundingClientRect();
  if (blockRect.width === 0 || blockRect.height === 0) return [];
  return Array.from(block.querySelectorAll<HTMLAnchorElement>("a[href]"))
    .map((a) => {
      const r = a.getBoundingClientRect();
      return {
        url: a.href,
        xFrac: (r.left - blockRect.left) / blockRect.width,
        yFrac: (r.top - blockRect.top) / blockRect.height,
        wFrac: r.width / blockRect.width,
        hFrac: r.height / blockRect.height,
      };
    })
    .filter((l) => l.wFrac > 0 && l.hFrac > 0);
}

export async function exportReportPdf(
  container: HTMLElement,
  filename: string
): Promise<number> {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import("jspdf"),
    import("html2canvas-pro"),
  ]);

  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;
  const maxHeight = pageHeight - margin * 2;
  const gap = 5;
  /** 頁尾剩餘空間小於此值時，寧可整段換頁也不要切出一條窄縫 */
  const minSliceMm = 25;

  const blocks = Array.from(container.querySelectorAll<HTMLElement>(".pdf-block"));
  let y = margin;
  let isFirstBlock = true;

  for (const block of blocks) {
    const links = collectLinks(block);
    const canvas = await html2canvas(block, {
      scale: 2,
      backgroundColor: "#ffffff",
      logging: false,
    });
    if (canvas.width === 0 || canvas.height === 0) continue;

    const widthMm = maxWidth;
    const totalHeightMm = (canvas.height / canvas.width) * widthMm;
    const pxPerMm = canvas.width / widthMm;

    if (
      !isFirstBlock &&
      pageHeight - margin - y < minSliceMm &&
      totalHeightMm > pageHeight - margin - y
    ) {
      pdf.addPage();
      y = margin;
    }

    let consumedMm = 0;
    let sourceOffsetPx = 0;
    let firstSlice = true;

    while (consumedMm < totalHeightMm - 0.01) {
      const availableMm = firstSlice ? pageHeight - margin - y : maxHeight;
      if (availableMm <= 0) {
        pdf.addPage();
        y = margin;
        continue;
      }
      const sliceHeightMm = Math.min(availableMm, totalHeightMm - consumedMm);
      const sliceHeightPx = Math.min(
        Math.round(sliceHeightMm * pxPerMm),
        canvas.height - sourceOffsetPx
      );

      const sliceCanvas = document.createElement("canvas");
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = sliceHeightPx;
      const ctx = sliceCanvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        canvas,
        0, sourceOffsetPx, canvas.width, sliceHeightPx,
        0, 0, canvas.width, sliceHeightPx
      );
      const actualSliceHeightMm = sliceCanvas.height / pxPerMm;

      pdf.addImage(
        sliceCanvas.toDataURL("image/jpeg", 0.92),
        "JPEG",
        margin,
        y,
        widthMm,
        actualSliceHeightMm
      );

      // 這一段涵蓋的原始區塊高度範圍（相對整個 block 的 mm 座標），
      // 用來判斷每個連結落在哪一段、並換算成這一頁上的實際座標
      const sliceTopMm = consumedMm;
      const sliceBottomMm = consumedMm + actualSliceHeightMm;
      for (const link of links) {
        const linkTopMm = link.yFrac * totalHeightMm;
        const linkBottomMm = (link.yFrac + link.hFrac) * totalHeightMm;
        const overlapTop = Math.max(linkTopMm, sliceTopMm);
        const overlapBottom = Math.min(linkBottomMm, sliceBottomMm);
        if (overlapBottom > overlapTop) {
          pdf.link(
            margin + link.xFrac * widthMm,
            y + (overlapTop - sliceTopMm),
            link.wFrac * widthMm,
            overlapBottom - overlapTop,
            { url: link.url }
          );
        }
      }

      consumedMm += actualSliceHeightMm;
      sourceOffsetPx += sliceHeightPx;
      y += actualSliceHeightMm;
      firstSlice = false;

      if (consumedMm < totalHeightMm - 0.01) {
        pdf.addPage();
        y = margin;
      }
    }

    y += gap;
    isFirstBlock = false;
  }

  pdf.save(filename);
  return pdf.getNumberOfPages();
}
