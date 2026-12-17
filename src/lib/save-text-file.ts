/**
 * Saves `content` as a file named `fileName` on the device (the CSV exports, PLAN 8.2): a link to
 * a local blob, clicked and released. Nothing leaves the device. The blob is released on the next
 * turn of the event loop: some browsers still start the download after `click()` returns.
 */
export function saveTextFile(fileName: string, content: string, mimeType = 'text/csv'): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${mimeType};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
