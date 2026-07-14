/**
 * PDF 匯出（純前端）：
 * 把報告容器內的每個 .pdf-block 區塊用 html2canvas-pro 轉成圖片，
 * 依 A4 高度自動分頁後塞進 jsPDF；區塊本身比一頁還高時（例如多天的行程表）
 * 會直接切成好幾頁的滿版圖片，而不是整塊縮小塞進一頁（縮小會讓字小到看不清楚）。
 *
 * 為什麼用 DOM 轉圖而不是 jsPDF 直接畫文字：
 * jsPDF 內建字型不支援中文，嵌入 CJK 字型檔要多載 10MB+；
 * 轉圖走瀏覽器字型，中文排版所見即所得。
 * （html2canvas-pro 支援 Tailwind v4 的 oklch 色彩，原版 html2canvas 不支援）
 *
 * 圖片本身不能點擊，所以景點/飯店的 Google Maps 連結改用
 * `data-map-url` 屬性標記，匯出時量測每個標記在區塊內的相對位置，
 * 換算成 PDF 座標後用 pdf.link() 疊加一塊透明可點擊區域。
 */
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

  const blocks = Array.from(container.querySelectorAll<HTMLElement>(".pdf-block"));
  let y = margin;
  let isFirstBlock = true;

  for (const block of blocks) {
    const blockRect = block.getBoundingClientRect();
    const links = Array.from(block.querySelectorAll<HTMLElement>("[data-map-url]")).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        url: el.getAttribute("data-map-url")!,
        left: r.left - blockRect.left,
        top: r.top - blockRect.top,
        width: r.width,
        height: r.height,
      };
    });

    const canvas = await html2canvas(block, {
      scale: 2,
      backgroundColor: "#ffffff",
      logging: false,
    });

    const width = maxWidth;
    const factor = width / blockRect.width; // mm per CSS px（水平/垂直共用，不變形）
    const totalHeight = (canvas.height / canvas.width) * width;

    if (totalHeight <= maxHeight) {
      // 整塊放得下：跟其他小區塊一樣堆疊在同一頁，放不下才換頁
      if (!isFirstBlock && y + totalHeight > pageHeight - margin) {
        pdf.addPage();
        y = margin;
      }
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", margin, y, width, totalHeight);
      for (const link of links) {
        pdf.link(margin + link.left * factor, y + link.top * factor, link.width * factor, link.height * factor, {
          url: link.url,
        });
      }
      y += totalHeight + gap;
    } else {
      // 區塊本身比一頁還高：切成好幾張滿版圖片分頁放，維持原本大小不縮小
      if (!isFirstBlock) {
        pdf.addPage();
        y = margin;
      }
      const pxPerMm = canvas.width / width;
      const pageHeightPx = Math.floor(maxHeight * pxPerMm);
      let renderedPx = 0;
      let firstSlice = true;
      while (renderedPx < canvas.height) {
        const sliceHeightPx = Math.min(pageHeightPx, canvas.height - renderedPx);
        const sliceCanvas = document.createElement("canvas");
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeightPx;
        const ctx = sliceCanvas.getContext("2d")!;
        ctx.drawImage(canvas, 0, renderedPx, canvas.width, sliceHeightPx, 0, 0, canvas.width, sliceHeightPx);

        if (!firstSlice) {
          pdf.addPage();
          y = margin;
        }
        const sliceHeightMm = sliceHeightPx / pxPerMm;
        pdf.addImage(sliceCanvas.toDataURL("image/jpeg", 0.92), "JPEG", margin, y, width, sliceHeightMm);

        // 這個切片對應到原圖的 CSS px 範圍 [cssTop, cssBottom)，只疊加落在範圍內的連結
        const cssTop = renderedPx / 2;
        const cssBottom = (renderedPx + sliceHeightPx) / 2;
        for (const link of links) {
          const linkCenter = link.top + link.height / 2;
          if (linkCenter >= cssTop && linkCenter < cssBottom) {
            pdf.link(
              margin + link.left * factor,
              margin + (link.top - cssTop) * factor,
              link.width * factor,
              link.height * factor,
              { url: link.url }
            );
          }
        }

        renderedPx += sliceHeightPx;
        y += sliceHeightMm;
        firstSlice = false;
      }
      y += gap;
    }
    isFirstBlock = false;
  }

  pdf.save(filename);
  return pdf.getNumberOfPages();
}
