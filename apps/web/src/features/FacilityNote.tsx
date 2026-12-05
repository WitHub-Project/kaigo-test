import { useState } from 'react';
import { store } from '../app/services';
import { useApp } from '../app/state';
import { useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { t } from '../messages/ja';
import { Button, TextArea } from '../ui/kit';
import { facilityNoteText as M } from '../messages/screens/facilityNote';

export const facilityNoteId = (caseId: string | null): string => (caseId ? `case:${caseId}` : 'general');

/** 施設の補足（P6-11）：ケースごとに施設の手順を足す。端末の中だけに保存し、管理者だけが直せる */
export function FacilityNote({ caseId }: { caseId: string }) {
  const { user } = useApp();
  const id = facilityNoteId(caseId);
  const { data, reload } = useLoad(() => store.facilityNotes.get(id), [id]);
  const [draft, setDraft] = useState<string | null>(null);
  const editable = can(user, 'facility-settings');
  if (!data?.text && !editable) return null;
  return (
    <section className="mt-3 rounded-xl border-2 border-dashed border-brand/40 p-3">
      <h4 className="text-sm font-bold">{M.t01 /* 🏥 施設の補足 */}</h4>
      {draft === null ? (
        <>
          {data?.text ? <p className="whitespace-pre-wrap">{data.text}</p> : <p className="text-sm text-ink/75 dark:text-white/75">{M.t02 /* まだありません */}</p>}
          {editable && (
            <Button size="sm" variant="ghost" onClick={() => setDraft(data?.text ?? '')}>
              {data?.text ? t.common.edit : t.common.add}
            </Button>
          )}
        </>
      ) : (
        <div className="space-y-2">
          <TextArea label={M.t03 /* 施設の手順・連絡先など */} value={draft} onChange={setDraft} rows={3} />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                if (draft.trim()) await store.facilityNotes.put({ id, text: draft.trim(), updatedBy: user!.id, updatedAt: Date.now() });
                else await store.facilityNotes.delete(id);
                setDraft(null);
                reload();
              }}
            >
              {t.common.save}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              {t.common.cancel}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
