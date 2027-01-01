import { api } from '@saicommons/drawer';
import { confirmAction, showAlert } from './alerts';
import './saicommons';

type Translate = (key: string, params?: Record<string, string>) => string;

/**
 * Lets anyone report content as objectionable. It lands in the Sai Commons feedback list, which administrators
 * read in the profile drawer.
 */
export function reportContent(t: Translate, item: { kind: 'bhajan' | 'presentation'; name: string; id: string; url: string }, email?: string) {
  confirmAction({
    title: t('report.action'),
    message: t('report.confirm', { name: item.name }),
    confirmLabel: t('report.send'),
    cancelLabel: t('common.cancel'),
    onConfirm: async () => {
      try {
        // For the administrators, so not translated.
        await api.submitFeedback(`Reported ${item.kind}: "${item.name}" (id ${item.id})\n${item.url}`, email, 'Report', 'other', undefined, item.url);
        showAlert(t('report.action'), t('report.thanks'));
      } catch {
        showAlert(t('report.action'), t('report.failed'));
      }
    },
  });
}
