import { useCallback, useEffect, useState } from 'react';
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, PlusIcon } from 'lucide-react';
import { supabase } from '../supabase';
import { moveRow, nextPosition, nextRef } from '../order';
import { clean, FieldsEditor, Notice, previewUrl, SaveButton, ScreenHeader, type FieldSpec } from '../form';
import { Block } from './HomeSection';
import { SquareButton } from './ProjectsSection';

/**
 * William's rooms for the "on a wall" images: one image with the inside of the
 * frame painted pure green, and if he likes a second one with the light on
 * top, on transparency. Every print gets its own at the next publish, in the
 * frame closest to its shape.
 */
const ROOM = (key: string, label: string): FieldSpec => ({
  kind: 'group',
  key,
  label,
  fields: [
  {
    kind: 'media',
    key: 'room',
    label: 'Pièce, cadre en vert',
    accept: 'image',
    folder: 'mockups',
    optional: true,
    greenScreen: 'required',
    hint: 'PNG, l’intérieur du cadre peint en vert pur (#00FF00), vu de face.'
  },
  {
    kind: 'media',
    key: 'lights',
    label: 'Lumière par-dessus (facultatif)',
    accept: 'image',
    folder: 'mockups',
    optional: true,
    greenScreen: 'light',
    hint: 'PNG transparent de la même taille : reflets sur le verre, ombre du cadre.'
  }]

});
const ROOMS: FieldSpec[] = [
ROOM('portrait', 'Cadre vertical'),
ROOM('landscape', 'Cadre horizontal'),
ROOM('square', 'Cadre carré')];


/** The block under the products: a commission, worked out with the buyer. */
const COMMISSION: FieldSpec[] = [
{ kind: 'text', key: 'title', label: 'Titre' },
{ kind: 'textarea', key: 'text', label: 'Texte', rows: 4 },
{ kind: 'text', key: 'button', label: 'Texte du bouton', hint: 'Le bouton ouvre un e-mail vers l’adresse du bloc Contact.' }];


type Value = Record<string, unknown>;

interface VariantRow {
  sku: string;
  product_id: string;
  id: string;
  label: string;
  price_cents: number;
  stock: number | null;
  position: number;
  i18n?: Record<string, unknown>;
}

interface ProductRow extends Value {
  id: string;
  name: string;
  ref: string;
  family: string;
  image: string;
  position: number;
  published: boolean;
  designs: Value[];
  variants: VariantRow[];
}

const slug = (s: string) =>
s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** An id nothing in the list has yet, and marks it taken. */
function freshId(base: string, taken: Set<unknown>): string {
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

const WALL: FieldSpec = {
  kind: 'media',
  key: 'mockup',
  label: 'Image au mur (facultatif)',
  accept: 'image',
  folder: 'products',
  optional: true,
  hint: 'Pour un poster : sans image ici, elle est composée à la publication à partir des modèles de pièce, en bas de l’écran Boutique.'
};
const MODEL: FieldSpec = {
  kind: 'media',
  key: 'model',
  label: 'Modèle 3D (facultatif)',
  accept: 'model',
  folder: 'models',
  optional: true,
  hint: 'Pour les figurines et dioramas — pas pour un poster, qui est une image plate.'
};

const DETAILS: FieldSpec[] = [
{ kind: 'checkbox', key: 'published', label: 'Visible dans la boutique', hint: 'Décoche pour retirer le produit de la vente sans le supprimer.' },
{ kind: 'text', key: 'name', label: 'Nom' },
{ kind: 'text', key: 'ref', label: 'Référence', hint: 'Ex. « ART—04 ».', fixed: true },
{
  kind: 'select',
  key: 'family',
  label: 'Rayon',
  options: [
  { value: 'Poster', label: 'Poster' },
  { value: 'Figurine', label: 'Figurine' },
  { value: 'Diorama', label: 'Diorama' }]

},
{ kind: 'text', key: 'kind', label: 'Ligne de catégorie', hint: 'Affichée au-dessus du nom, ex. « Poster · Fine art print ».' },
{ kind: 'textarea', key: 'blurb', label: 'Description', rows: 3 },
{ kind: 'text', key: 'spec', label: 'Matériaux et finition' },
{ kind: 'text', key: 'lead_time', label: 'Délai', hint: 'Ex. « Printed to order · ships in 5–7 days ».' }];


/** What a product shows when it comes in one version. With designs, each has its own. */
const PICTURES: FieldSpec[] = [
{ kind: 'media', key: 'image', label: 'Photo', accept: 'image', folder: 'products' },
WALL,
MODEL];


const CHOICES: FieldSpec[] = [
{
  kind: 'list',
  key: 'designs',
  label: 'Designs (facultatif)',
  hint: 'Pour laisser choisir une couleur ou une autre version : chaque design a sa photo, qui devient l’image principale quand on le choisit. Le premier est affiché d’abord. Le prix et le stock restent ceux du format.',
  item: [
  { kind: 'text', key: 'label', label: 'Nom', hint: 'Ex. « Red », « Night version ».' },
  { kind: 'media', key: 'image', label: 'Photo', accept: 'image', folder: 'products' },
  { kind: 'color', key: 'color', label: 'Couleur (facultatif)', hint: 'Avec une couleur, le bouton est une pastille. Sans, c’est une miniature de la photo.' },
  WALL,
  MODEL],

  itemTitle: (v) => String(v.label || 'Nouveau design'),
  newItem: () => ({ label: '', color: '', image: '', mockup: null, model: null })
},
{
  kind: 'list',
  key: 'variants',
  label: 'Formats',
  hint: 'Chaque format a son prix et son stock.',
  item: [
  { kind: 'text', key: 'label', label: 'Format', hint: 'Ex. « 50 × 70 cm », « 18 cm ».' },
  { kind: 'text', key: 'price', label: 'Prix (€)', hint: 'Ex. 60 ou 59,90.', fixed: true },
  { kind: 'text', key: 'stock', label: 'Stock', hint: 'Vide = fabriqué à la commande. 0 = épuisé.', fixed: true }],

  itemTitle: (v) => `${v.label || 'Nouveau format'}${v.price ? ` — ${v.price} €` : ''}`,
  newItem: () => ({ label: '', price: '', stock: '' })
}];


const fieldsFor = (draft: Value): FieldSpec[] =>
(draft.designs as Value[]).length ? [...DETAILS, ...CHOICES] : [...DETAILS, ...PICTURES, ...CHOICES];

/**
 * Keeps the main photo and the designs telling the same story. The first
 * design added joins the version the product already has, which becomes the
 * first choice instead of vanishing from the shop; from then on the product's
 * own pictures are the first design's.
 */
function withDesigns(before: Value, next: Value): Value {
  let designs = next.designs as Value[];
  if (!(before.designs as Value[]).length && designs.length === 1 && before.image) {
    const { image, mockup, model } = before;
    // This id is what carts and orders from before call this version.
    designs = [{ id: 'original', label: 'Original', color: '', image, mockup, model }, ...designs];
  }
  const first = designs[0];
  return first?.image ?
  { ...next, designs, image: first.image, mockup: first.mockup ?? null, model: first.model ?? null } :
  { ...next, designs };
}


/** The variants as the form edits them: prices in euros and stock as text. */
function toForm(row: ProductRow): Value {
  // Translations sit in "i18n" columns; the form engine reads "_i18n".
  const { i18n, ...columns } = row;
  return {
    ...columns,
    _i18n: i18n ?? {},
    model: row.model ?? null,
    mockup: row.mockup ?? null,
    designs: row.designs ?? [],
    variants: [...row.variants].
    sort((a, b) => a.position - b.position).
    map((v) => ({
      sku: v.sku,
      id: v.id,
      label: v.label,
      price: String(v.price_cents / 100).replace('.', ','),
      stock: v.stock === null ? '' : String(v.stock),
      _i18n: v.i18n ?? {}
    }))
  };
}

export function ShopSection() {
  const [rows, setRows] = useState<ProductRow[] | null>(null);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [commission, setCommission] = useState<Value | null>(null);
  const [rooms, setRooms] = useState<Value | null>(null);

  useEffect(() => {
    supabase.
    from('site_content').
    select('key, value').
    in('key', ['custom', 'mockup']).
    then(({ data }) => {
      const values = Object.fromEntries((data ?? []).map((r) => [r.key, r.value as Value]));
      setCommission(values.custom ?? null);
      setRooms(values.mockup ?? null);
    });
  }, []);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('products').select('*, variants(*)').order('position');
    if (error) setNotice(`Impossible de charger la boutique : ${error.message}`);else
    setRows(data as ProductRow[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const move = async (from: number, to: number) => {
    if (!rows) return;
    const error = await moveRow('products', rows, from, to);
    setNotice(error ? `Ordre non enregistré : ${error.message}` : 'Ordre enregistré. Publie pour le voir sur le site.');
    load();
  };

  // The home page shows the first three that are for sale.
  const onHome = new Set((rows ?? []).filter((r) => r.published).slice(0, 3).map((r) => r.id));

  if (editing) {
    return (
      <ProductEditor
        initial={editing}
        existingIds={(rows ?? []).map((r) => r.id)}
        onDone={(message) => {
          setEditing(null);
          setNotice(message);
          load();
        }} />);


  }

  return (
    <>
      <ScreenHeader
        title="BOUTIQUE"
        intro="Prix et stock sont lus en direct au moment du paiement : un changement de stock compte tout de suite. Le reste apparaît sur le site à la prochaine publication. L’ordre ici est l’ordre de la boutique, et les trois premiers sont sur la page d’accueil.">

        <button
          type="button"
          onClick={() =>
          setEditing({
            id: '',
            name: '',
            ref: nextRef('ART', 2, rows ?? []),
            kind: '',
            family: 'Poster',
            blurb: '',
            spec: '',
            image: '',
            model: null,
            currency: 'EUR',
            lead_time: '',
            position: nextPosition(rows ?? []),
            published: true,
            designs: [],
            i18n: {},
            variants: []
          })
          }
          className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2 font-display text-sm tracking-tight text-bg">

          <PlusIcon className="h-4 w-4" aria-hidden="true" />
          NOUVEAU PRODUIT
        </button>
      </ScreenHeader>
      <Notice text={notice} />

      {rows ?
      <ol className="flex flex-col gap-2">
          {rows.map((row, i) => {
          const prices = row.variants.map((v) => v.price_cents);
          const stock = row.variants.reduce<number | null>(
            (sum, v) => v.stock === null || sum === null ? null : sum + v.stock,
            0
          );
          return (
            <li key={row.id} className={`flex items-center gap-4 border border-line p-3 ${row.published ? '' : 'opacity-60'}`}>
                {row.image ?
              <img src={previewUrl(row.image)} alt="" className="h-14 w-14 border border-line object-contain" /> :

              <span className="h-14 w-14 border border-dashed border-line" />
              }
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-sm tracking-tight">{row.name.toUpperCase()}</span>
                  <span className="font-mono text-[11px] text-muted">
                    {row.family}
                    {prices.length ? ` · dès ${euros(Math.min(...prices))}` : ' · aucun format'}
                    {stock === null ? ' · à la commande' : ` · ${stock} en stock`}
                    {row.designs.length > 1 ? ` · ${row.designs.length} designs` : ''}
                    {row.published ? onHome.has(row.id) ? ' · sur l’accueil' : '' : ' · masqué'}
                  </span>
                </span>
                <span className="flex gap-1">
                  <SquareButton label="Monter" disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUpIcon className="h-3.5 w-3.5" />
                  </SquareButton>
                  <SquareButton label="Descendre" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDownIcon className="h-3.5 w-3.5" />
                  </SquareButton>
                  <SquareButton label="Modifier" onClick={() => setEditing(row)}>
                    <PencilIcon className="h-3.5 w-3.5" />
                  </SquareButton>
                </span>
              </li>);

        })}
        </ol> :
      <p className="text-sm text-muted">Chargement…</p>}

      {commission ?
      <div className="mt-8">
          <Block
          blockKey="custom"
          title="Projet sur mesure"
          fields={COMMISSION}
          initial={commission}
          open={false} />

        </div> :
      null}

      {rooms ?
      <div className="mt-3">
          <Block blockKey="mockup" title="Posters au mur — modèles de pièce" fields={ROOMS} initial={rooms} open={false} />
        </div> :
      null}
    </>);

}

function ProductEditor({
  initial,
  existingIds,
  onDone




}: {initial: ProductRow;existingIds: string[];onDone: (message: string | null) => void;}) {
  const isNew = !initial.id;
  const start = toForm(initial);
  const [draft, setDraft] = useState<Value>(start);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const dirty = isNew || JSON.stringify(draft) !== JSON.stringify(start);
  const fields = fieldsFor(draft);

  const save = async () => {
    const v = clean(fields, draft);
    const name = String(v.name ?? '');
    if (!name) return setNotice('Il faut un nom.');

    // A design's id is given once and kept: carts and orders refer to it,
    // whatever its name becomes.
    const designs: Value[] = [];
    const designIds = new Set((v.designs as Value[]).map((d) => d.id).filter(Boolean));
    for (const [i, raw] of (v.designs as Value[]).entries()) {
      const label = String(raw.label ?? '');
      if (!label) return setNotice(`Design ${i + 1} : il manque son nom.`);
      if (!raw.image) return setNotice(`Design « ${label} » : il manque sa photo.`);
      designs.push({ ...raw, id: raw.id || freshId(slug(label) || 'design', designIds) });
    }
    if (!v.image) return setNotice('Il faut une photo.');

    // Turn the form's text back into what the shop runs on, refusing
    // anything it could not charge correctly.
    const variants: Omit<VariantRow, 'product_id'>[] = [];
    const variantIds = new Set((v.variants as Value[]).map((x) => x.id).filter(Boolean));
    for (const [i, raw] of ((v.variants as Value[]) ?? []).entries()) {
      const label = String(raw.label ?? '').trim();
      const price = Number(String(raw.price ?? '').replace(',', '.').replace(/[^\d.]/g, ''));
      const stockText = String(raw.stock ?? '').trim();
      const stock = stockText === '' ? null : Number(stockText);
      if (!label) return setNotice(`Format ${i + 1} : il manque son nom.`);
      if (!Number.isFinite(price) || price <= 0) return setNotice(`« ${label} » : le prix n’est pas un nombre.`);
      if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
        return setNotice(`« ${label} » : le stock doit être un nombre entier, ou vide.`);
      }
      variants.push({
        sku: String(raw.sku || ''),
        id: String(raw.id || freshId(slug(label) || 'format', variantIds)),
        label,
        price_cents: Math.round(price * 100),
        stock,
        position: i,
        i18n: (raw._i18n as Record<string, unknown>) ?? {}
      });
    }
    if (!variants.length) return setNotice('Il faut au moins un format, avec son prix.');

    let id = initial.id;
    if (isNew) {
      id = slug(name) || 'produit';
      while (existingIds.includes(id)) id += '-2';
    }
    for (const variant of variants) {
      // A new format gets its stock-keeping code from the product's id, which
      // no other product has. Two products can share a reference by mistake,
      // and one would then take over the other's formats.
      if (!variant.sku) variant.sku = `WV-${id}-${variant.id}`.toUpperCase();
    }

    setSaving(true);
    setNotice(null);
    const product = {
      id,
      ref: v.ref ?? '',
      name,
      kind: v.kind,
      family: v.family,
      blurb: v.blurb,
      spec: v.spec,
      image: v.image,
      model: v.model || null,
      mockup: v.mockup || null,
      designs,
      published: Boolean(v.published),
      lead_time: v.lead_time,
      currency: 'EUR',
      position: initial.position,
      i18n: v._i18n ?? {}
    };
    const { error: productError } = await supabase.from('products').upsert(product);
    if (productError) {
      setSaving(false);
      return setNotice(`Non enregistré : ${productError.message}`);
    }

    const { error: variantsError } = await supabase.
    from('variants').
    upsert(variants.map((variant) => ({ ...variant, product_id: id })));
    if (variantsError) {
      setSaving(false);
      return setNotice(`Formats non enregistrés : ${variantsError.message}`);
    }

    const kept = new Set(variants.map((x) => x.sku));
    const removed = initial.variants.filter((x) => !kept.has(x.sku)).map((x) => x.sku);
    if (removed.length) {
      const { error } = await supabase.from('variants').delete().in('sku', removed);
      if (error) {
        setSaving(false);
        // A format that has been ordered is referenced by that order.
        return setNotice(
          'Un format retiré a déjà été commandé, il ne peut pas être supprimé : remets-le et passe son stock à 0 pour l’épuiser.'
        );
      }
    }

    setSaving(false);
    onDone(`« ${name} » enregistré. Publie pour le voir sur le site.`);
  };

  const remove = async () => {
    if (!window.confirm(`Supprimer définitivement « ${initial.name} » de la boutique ?`)) return;
    setSaving(true);
    const { data, error } = await supabase.rpc('remove_product', { p_id: initial.id });
    setSaving(false);
    if (error) return setNotice(`Suppression impossible : ${error.message}`);
    onDone(
      data === 'hidden' ?
      `« ${initial.name} » figure dans une commande : il est masqué au lieu d’être supprimé, pour garder l’historique. Publie pour le retirer du site.` :
      `« ${initial.name} » supprimé. Publie pour le retirer du site.`
    );
  };

  return (
    <>
      <ScreenHeader title={isNew ? 'NOUVEAU PRODUIT' : initial.name.toUpperCase()}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (!dirty || window.confirm('Quitter sans enregistrer ?')) && onDone(null)}
            className="border border-line px-4 py-2 text-sm transition-colors hover:border-ink">

            Retour
          </button>
          <SaveButton dirty={dirty} saving={saving} onSave={save} />
        </div>
      </ScreenHeader>
      <Notice text={notice} />
      <FieldsEditor fields={fields} value={draft} onChange={(next) => setDraft(withDesigns(draft, next))} />
      {!isNew ?
      <div className="mt-10 border-t border-line pt-5">
          <button
          type="button"
          onClick={remove}
          disabled={saving}
          className="border border-line px-4 py-2 text-sm text-muted transition-colors hover:border-ink hover:text-ink disabled:opacity-40">

            Supprimer ce produit
          </button>
        </div> :
      null}
    </>);

}
