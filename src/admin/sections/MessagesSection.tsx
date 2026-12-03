import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Notice, ScreenHeader } from '../form';

interface MessageRow {
  id: string;
  created_at: string;
  kind: 'commission' | 'order' | 'collab' | 'other';
  name: string;
  email: string;
  message: string;
  budget: string | null;
  lang: string | null;
  page: string | null;
  emailed: boolean;
  read_at: string | null;
}

const KINDS: Record<MessageRow['kind'], string> = {
  commission: 'Projet sur mesure',
  order: 'Question sur une commande',
  collab: 'Collaboration',
  other: 'Autre'
};

const date = (iso: string) =>
new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * What visitors sent through the site's contact form, newest first.
 *
 * Every message lands here, mail service or not; with one set up, each also
 * arrives in William's inbox. Answering is done from his own mail, so the
 * conversation lives where his others do.
 */
export function MessagesSection() {
  const [messages, setMessages] = useState<MessageRow[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('messages').select('*').order('created_at', { ascending: false });
    if (error) return setNotice(`Impossible de charger les messages : ${error.message}`);
    setMessages(data as MessageRow[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setRead = async (message: MessageRow, read: boolean) => {
    const { error } = await supabase.
    from('messages').
    update({ read_at: read ? new Date().toISOString() : null }).
    eq('id', message.id);
    if (error) setNotice(`Non enregistré : ${error.message}`);else
    load();
  };

  const remove = async (message: MessageRow) => {
    if (!window.confirm(`Supprimer définitivement le message de ${message.name} ?`)) return;
    const { error } = await supabase.from('messages').delete().eq('id', message.id);
    if (error) setNotice(`Suppression impossible : ${error.message}`);else
    load();
  };

  const unread = (messages ?? []).filter((m) => !m.read_at).length;

  return (
    <>
      <ScreenHeader
        title="MESSAGES"
        intro={
        messages ?
        unread ?
        `${unread} message${unread > 1 ? 's' : ''} non lu${unread > 1 ? 's' : ''}. Réponds depuis ta boîte mail : le bouton Répondre ouvre un mail déjà adressé.` :
        'Tout est lu.' :
        undefined
        } />

      <Notice text={notice} />

      {messages ?
      messages.length ?
      <ol className="flex flex-col gap-3">
            {messages.map((m) =>
        <li key={m.id} className={`border p-4 ${m.read_at ? 'border-line' : 'border-ink'}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="font-mono text-[11px] text-muted">
                    {date(m.created_at)} · {KINDS[m.kind]}
                    {m.lang ? ` · ${m.lang.toUpperCase()}` : ''}
                  </span>
                  {m.read_at ? null : <span className="font-mono text-[10px] uppercase tracking-[0.18em]">Non lu</span>}
                </div>
                <p className="mt-2 text-sm">
                  <span className="font-medium">{m.name}</span>{' '}
                  <span className="select-all font-mono text-[12px] text-muted">{m.email}</span>
                </p>
                {m.budget ? <p className="mt-1 text-sm text-muted">Budget : {m.budget}</p> : null}
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{m.message}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <a
              href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${KINDS[m.kind]} — William Vasseur`)}`}
              onClick={() => {
                if (!m.read_at) setRead(m, true);
              }}
              className="rounded-full bg-ink px-4 py-1.5 text-sm text-bg">

                    Répondre
                  </a>
                  <button
              type="button"
              onClick={() => setRead(m, !m.read_at)}
              className="border border-line px-3 py-1.5 text-sm transition-colors hover:border-ink">

                    {m.read_at ? 'Marquer comme non lu' : 'Marquer comme lu'}
                  </button>
                  <button
              type="button"
              onClick={() => remove(m)}
              className="border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:border-ink hover:text-ink">

                    Supprimer
                  </button>
                  <span className="ml-auto text-[11px] text-muted">
                    {m.emailed ? 'Aussi reçu par e-mail' : 'Pas envoyé par e-mail'}
                  </span>
                </div>
              </li>
        )}
          </ol> :
      <p className="text-sm text-muted">Aucun message pour l’instant.</p> :

      <p className="text-sm text-muted">Chargement…</p>}
    </>);

}
