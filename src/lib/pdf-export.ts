/**
 * PDF 匯出（純前端）：
 * 把報告容器內的每個 .pdf-block 區塊用 html2canvas-pro 轉成圖片，
 * 依 A4 高度自動分頁後塞進 jsPDF。
 *
 * 為什麼用 DOM 轉圖而不是 jsPDF 直接畫文字：
 * jsPDF 內建字型不支援中文，嵌入 CJK 字型檔要多載 10MB+；
 * 轉圖走瀏覽器字型，中文排版所見即所得。
 * （html2canvas-pro 支援 Tailwind v4 的 oklch 色彩，原版 html2canvas 不支援）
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
    const canvas = await html2canvas(block, {
      scale: 2,
      backgroundColor: "#ffffff",
      logging: false,
    });

    // 轉成 A4 內容寬度的等比尺寸；單一區塊比一頁高時縮小到整頁
    let width = maxWidth;
    let height = (canvas.height / canvas.width) * width;
    if (height > maxHeight) {
      width = width * (maxHeight / height);
      height = maxHeight;
    }

    // 放不下就換頁
    if (!isFirstBlock && y + height > pageHeight - margin) {
      pdf.addPage();
      y = margin;
    }

    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", margin, y, width, height);
    y += height + gap;
    isFirstBlock = false;
  }

  pdf.save(filename);
  return pdf.getNumberOfPages();
}
