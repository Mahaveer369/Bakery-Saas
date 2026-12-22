// A native modal keeps focus inside the sheet and returns it to the opener on close.
export function openSheet(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  dialog.showModal();
  return () => dialog.close();
}
