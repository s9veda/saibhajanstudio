export type ConfirmActionOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
};

export type DialogRequest =
  | { kind: 'confirm'; options: ConfirmActionOptions }
  | { kind: 'alert'; title: string; message?: string };

type DialogListener = (request: DialogRequest) => void;

const dialogListeners = new Set<DialogListener>();

export function subscribeDialogs(listener: DialogListener): () => void {
  dialogListeners.add(listener);
  return () => {
    dialogListeners.delete(listener);
  };
}

export function emitDialogEvent(request: DialogRequest): boolean {
  if (dialogListeners.size === 0) return false;
  dialogListeners.forEach((listener) => listener(request));
  return true;
}
