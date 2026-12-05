'use client';

import { useCallback, useEffect, useState } from 'react';
import { Boxes, Layers, Package, Pill, Stethoscope, Users, type LucideIcon } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Button } from '@ariforce/ui/components/button';
import { Input } from '@ariforce/ui/components/input';
import { Label } from '@ariforce/ui/components/label';
import { toast } from '@ariforce/ui/components/sonner';
import { SearchSelect } from '@/components/dcr/search-select';
import { API_URL, toApiError } from '@/lib/api';

type Book = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  signupOpen: boolean;
  fieldPeople: number;
  products: number;
  doctors?: number;
  chemists?: number;
  stockists?: number;
};
type Person = {
  id: string;
  name: string;
  role: string;
  rank: number;
  manager: string | null;
  headquarters: string | null;
};
type Named = { id: string; name: string };
type ProductRow = { id: string; code: string; name: string; category: string | null };
type Customer = { id: string; name: string; headquarters: string | null };
type FieldPerson = Named & { role: string; divisionId: string | null; divisionName: string | null };
type Manager = Named & { role: string; divisionId: string };
type Mover = { userId: string; managerId: string; place: boolean };
type Detail = Book & {
  people: Person[];
  productRows: ProductRow[];
  doctors: Customer[];
  chemists: Customer[];
  stockists: Named[];
  unplaced: (Named & { role: string })[];
  directors: (Named & { member: boolean })[];
  unused: boolean;
};
type Roster = {
  directors: Named[];
  field: FieldPerson[];
  managers: Manager[];
  products: (ProductRow & { divisionId: string })[];
  doctors: Named[];
  chemists: Named[];
  stockists: Named[];
  headquarters: Named[];
};
type Kind = 'doctors' | 'chemists' | 'stockists';
type Section =
  | 'division'
  | 'people'
  | 'place'
  | 'move-person'
  | 'grant'
  | 'products'
  | 'move-product'
  | 'doctors'
  | 'chemists'
  | 'stockists'
  | 'rename'
  | 'close'
  | 'reopen'
  | 'delete';
type Screen =
  | { name: 'home' }
  | { name: 'wizard'; step: 1 | 2 | 3 | 4 | 5 }
  | { name: Section; id: string }
  | { name: 'add'; id: string; kind: Kind }
  | { name: 'transfer-wait'; id: string; subject: 'person' | 'product' };

const WINDOW = 20;

const TONE = {
  people: 'bg-[#1B2A4A] text-white',
  products: 'bg-[#0F766E] text-white',
  doctors: 'bg-[#1D4ED8] text-white',
  chemists: 'bg-[#B45309] text-white',
  stockists: 'bg-[#6D28D9] text-white',
} as const;

const BOX =
  'flex min-h-40 flex-col justify-between rounded-xl p-4 shadow-[0_12px_28px_-14px_rgba(15,23,42,0.55)]';
const ON =
  'w-fit rounded-md border border-white/40 bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/20';

const WIZARD = ['Name', 'People', 'Products', 'Customers', 'Review'] as const;
const KIND_LABEL: Record<Kind, string> = {
  doctors: 'doctor',
  chemists: 'chemist',
  stockists: 'stockist',
};

async function read(path: string) {
  const res = await fetch(`${API_URL}${path}`, { credentials: 'include' });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message || 'That did not load.');
  return json;
}

async function post(path: string, body?: unknown) {
  const res = await fetch(`${API_URL}/v1/division-books${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const json = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
    id?: string;
  };
  if (!res.ok) throw json;
  return json;
}

function message(e: unknown) {
  return toApiError(e).message || 'That did not work. Try again.';
}

function optionsOf(rows: Named[]) {
  return rows.map((row) => ({ id: row.id, label: row.name }));
}

function screenKey(screen: Screen) {
  if (screen.name === 'home') return 'home';
  if (screen.name === 'wizard') return `wizard-${screen.step}`;
  if (screen.name === 'add') return `add-${screen.kind}-${screen.id}`;
  if (screen.name === 'transfer-wait') return `wait-${screen.subject}-${screen.id}`;
  return `${screen.name}-${screen.id}`;
}

function personLine(person: Person) {
  const manager = person.manager ? `Reports to ${person.manager}` : 'No manager';
  const hq = person.headquarters ?? 'No headquarters';
  return `${person.role} · ${manager} · ${hq}`;
}

function narrow<T>(rows: T[], query: string, limit: number, text: (row: T) => string) {
  const q = query.trim().toLowerCase();
  const matched = q ? rows.filter((row) => text(row).toLowerCase().includes(q)) : rows;
  return { matched, shown: matched.slice(0, limit) };
}

export function DivisionsDesk() {
  const reduce = useReducedMotion();
  const [books, setBooks] = useState<Book[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [leaders, setLeaders] = useState<string[]>([]);
  const [movers, setMovers] = useState<Mover[]>([]);
  const [personId, setPersonId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [doctorIds, setDoctorIds] = useState<string[]>([]);
  const [chemistIds, setChemistIds] = useState<string[]>([]);
  const [stockistIds, setStockistIds] = useState<string[]>([]);
  const [territoryId, setTerritoryId] = useState('');
  const [transferUserId, setTransferUserId] = useState('');

  const load = useCallback(async () => {
    const json = (await read('/v1/division-books')) as { items?: Book[] };
    const items = json.items ?? [];
    const count = (value: unknown) => (Array.isArray(value) ? value.length : Number(value ?? 0));
    const filled = await Promise.all(
      items.map(async (item) => {
        if (typeof item.doctors === 'number') return item;
        const book = (await read(`/v1/division-books/${item.id}`)) as {
          doctors?: unknown;
          chemists?: unknown;
          stockists?: unknown;
        };
        return {
          ...item,
          doctors: count(book.doctors),
          chemists: count(book.chemists),
          stockists: count(book.stockists),
        };
      }),
    );
    setBooks(filled);
  }, []);

  const loadRoster = useCallback(async () => {
    const json = (await read('/v1/division-books/roster')) as Roster;
    setRoster(json);
  }, []);

  const loadBook = useCallback(async (id: string) => {
    const json = (await read(`/v1/division-books/${id}`)) as Detail;
    setDetail(json);
  }, []);

  useEffect(() => {
    void load().catch((e: Error) => setError(e.message));
    void loadRoster().catch(() => setRoster(null));
  }, [load, loadRoster]);

  useEffect(() => {
    if (screen.name === 'home' || screen.name === 'wizard') return;
    void loadBook(screen.id).catch((e: Error) => setError(e.message));
  }, [loadBook, screen]);

  const go = (next: Screen) => {
    setError(null);
    setScreen(next);
  };

  const run = async (fn: () => Promise<unknown>, done: string, next: Screen) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
      await loadRoster();
      if (next.name !== 'home' && next.name !== 'wizard') await loadBook(next.id);
      toast.success(done);
      go(next);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const current =
    detail && screen.name !== 'home' && screen.name !== 'wizard' && detail.id === screen.id
      ? detail
      : null;
  const others = (id: string) => books.filter((item) => item.id !== id && item.active);
  const resetWizard = () => {
    setTitle('');
    setLeaders([]);
    setMovers([]);
    setPersonId('');
    setManagerId('');
    setProductIds([]);
    setDoctorIds([]);
    setChemistIds([]);
    setStockistIds([]);
    setTerritoryId('');
  };

  const createDivision = async () => {
    const created = await post('', { name: title });
    const id = created.id;
    if (!id) throw new Error('The division was not created.');
    for (const leader of leaders) await post(`/${id}/grant`, { userId: leader });
    for (const mover of movers) {
      await post(mover.place ? '/place-person' : '/transfer-person', {
        userId: mover.userId,
        toDivisionId: id,
        managerId: mover.managerId,
      });
    }
    for (const productId of productIds) {
      await post('/move-product', { productId, toDivisionId: id });
    }
    for (const doctorId of doctorIds) {
      await post(`/doctors/${doctorId}/cover`, { divisionId: id, territoryId });
    }
    for (const chemistId of chemistIds) {
      await post(`/chemists/${chemistId}/cover`, { divisionId: id, territoryId });
    }
    for (const stockistId of stockistIds) {
      await post('/stockists/link', { stockistId, divisionId: id });
    }
  };

  const step = screen.name === 'wizard' ? screen.step : 0;
  const nameOf = (rows: Named[], id: string) => rows.find((row) => row.id === id)?.name ?? id;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={screenKey(screen)}
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? undefined : { opacity: 0, y: -8 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className={`mx-auto flex w-full flex-col gap-6 ${screen.name === 'division' || screen.name === 'people' || screen.name === 'products' || screen.name === 'doctors' || screen.name === 'chemists' || screen.name === 'stockists' ? 'max-w-5xl' : 'max-w-xl'}`}
      >
        {step > 0 && (
          <p className="text-sm text-muted-foreground">
            Step {step} of 5 · {WIZARD[step - 1]}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {screen.name === 'home' && (
          <Home
            books={books}
            onOpen={(id) => go({ name: 'division', id })}
            onAdd={() => {
              resetWizard();
              go({ name: 'wizard', step: 1 });
            }}
          />
        )}
        {screen.name === 'division' && current && (
          <DivisionHome
            book={current}
            onBack={() => go({ name: 'home' })}
            onOpen={(section) => go({ name: section, id: current.id })}
            onRename={() => go({ name: 'rename', id: current.id })}
            onClose={() => go({ name: 'close', id: current.id })}
            onReopen={() => go({ name: 'reopen', id: current.id })}
            onDelete={() => go({ name: 'delete', id: current.id })}
          />
        )}
        {screen.name === 'people' && current && (
          <People
            book={current}
            onBack={() => go({ name: 'division', id: current.id })}
            onPlace={() => go({ name: 'place', id: current.id })}
            onTransfer={(userId) => {
              setTransferUserId(userId);
              if (others(current.id).length > 0) go({ name: 'move-person', id: current.id });
              else go({ name: 'transfer-wait', id: current.id, subject: 'person' });
            }}
            onGrant={() => go({ name: 'grant', id: current.id })}
          />
        )}
        {screen.name === 'place' && current && (
          <Place
            people={current.unplaced}
            managers={current.people}
            busy={busy}
            onBack={() => go({ name: 'people', id: current.id })}
            onSave={(userId, manager) =>
              void run(
                () =>
                  post('/place-person', {
                    userId,
                    toDivisionId: current.id,
                    managerId: manager,
                  }),
                'Placed in this division.',
                { name: 'people', id: current.id },
              )
            }
          />
        )}
        {screen.name === 'move-person' && current && roster && (
          <MovePerson
            people={current.people.filter((person) => person.rank >= 1 && person.rank <= 7)}
            books={others(current.id)}
            managers={roster.managers}
            initialUserId={transferUserId}
            busy={busy}
            onBack={() => go({ name: 'people', id: current.id })}
            onSave={(userId, toDivisionId, manager) =>
              void run(
                () => post('/transfer-person', { userId, toDivisionId, managerId: manager }),
                'Transferred. They have left this division. Past work stays here.',
                { name: 'people', id: current.id },
              )
            }
          />
        )}
        {screen.name === 'grant' && current && (
          <Grant
            directors={current.directors.filter((person) => !person.member)}
            busy={busy}
            onBack={() => go({ name: 'people', id: current.id })}
            onSave={(userId) =>
              void run(() => post(`/${current.id}/grant`, { userId }), 'Director added.', {
                name: 'people',
                id: current.id,
              })
            }
          />
        )}
        {screen.name === 'products' && current && (
          <Products
            rows={current.productRows}
            open={current.active}
            onBack={() => go({ name: 'division', id: current.id })}
            onTransfer={() => {
              if (others(current.id).length > 0) go({ name: 'move-product', id: current.id });
              else go({ name: 'transfer-wait', id: current.id, subject: 'product' });
            }}
          />
        )}
        {screen.name === 'transfer-wait' && current && (
          <TransferWait
            subject={screen.subject}
            division={current.name}
            onBack={() =>
              go({
                name: screen.subject === 'person' ? 'people' : 'products',
                id: current.id,
              })
            }
            onAdd={() => {
              resetWizard();
              go({ name: 'wizard', step: 1 });
            }}
          />
        )}
        {screen.name === 'move-product' && current && (
          <MoveProduct
            products={current.productRows}
            books={others(current.id)}
            busy={busy}
            onBack={() => go({ name: 'products', id: current.id })}
            onSave={(productId, toDivisionId) =>
              void run(
                () => post('/move-product', { productId, toDivisionId }),
                'Product moved. Sales already filed stay here.',
                { name: 'products', id: current.id },
              )
            }
          />
        )}
        {screen.name === 'doctors' && current && (
          <Customers
            title="Doctors"
            rows={current.doctors}
            busy={busy}
            open={current.active}
            onBack={() => go({ name: 'division', id: current.id })}
            onAdd={() => go({ name: 'add', id: current.id, kind: 'doctors' })}
            onRemove={(doctorId) =>
              void run(
                () => post(`/doctors/${doctorId}/uncover`, { divisionId: current.id }),
                'Doctor removed from this division.',
                { name: 'doctors', id: current.id },
              )
            }
          />
        )}
        {screen.name === 'chemists' && current && (
          <Customers
            title="Chemists"
            rows={current.chemists}
            busy={busy}
            open={current.active}
            onBack={() => go({ name: 'division', id: current.id })}
            onAdd={() => go({ name: 'add', id: current.id, kind: 'chemists' })}
            onRemove={(chemistId) =>
              void run(
                () => post(`/chemists/${chemistId}/uncover`, { divisionId: current.id }),
                'Chemist removed from this division.',
                { name: 'chemists', id: current.id },
              )
            }
          />
        )}
        {screen.name === 'stockists' && current && (
          <Customers
            title="Stockists"
            rows={current.stockists.map((row) => ({ ...row, headquarters: null }))}
            busy={busy}
            open={current.active}
            onBack={() => go({ name: 'division', id: current.id })}
            onAdd={() => go({ name: 'add', id: current.id, kind: 'stockists' })}
            onRemove={(stockistId) =>
              void run(
                () => post('/stockists/unlink', { stockistId, divisionId: current.id }),
                'Stockist removed from this division.',
                { name: 'stockists', id: current.id },
              )
            }
          />
        )}
        {screen.name === 'add' && current && roster && (
          <AddCustomer
            kind={screen.kind}
            rows={available(roster, current, screen.kind)}
            places={roster.headquarters}
            busy={busy}
            onBack={() => go({ name: screen.kind, id: current.id })}
            onSave={(picked, territory) =>
              void run(
                async () => {
                  if (screen.kind === 'stockists') {
                    await post('/stockists/link', { stockistId: picked, divisionId: current.id });
                    return;
                  }
                  await post(`/${screen.kind}/${picked}/cover`, {
                    divisionId: current.id,
                    territoryId: territory,
                  });
                },
                'Added to this division.',
                { name: screen.kind, id: current.id },
              )
            }
          />
        )}
        {screen.name === 'rename' && current && (
          <Rename
            book={current}
            busy={busy}
            onBack={() => go({ name: 'division', id: current.id })}
            onSave={(name) =>
              void run(
                () => post(`/${current.id}/rename`, { name }),
                'Name saved. The short code follows the name.',
                { name: 'division', id: current.id },
              )
            }
          />
        )}
        {screen.name === 'close' && current && (
          <Confirm
            title={`Close ${current.name}`}
            body="New work stops. Calls, sales, and statements already filed stay. You can reopen it."
            action="Close division"
            busy={busy}
            onBack={() => go({ name: 'division', id: current.id })}
            onSave={() =>
              void run(() => post(`/${current.id}/close`), 'Closed. The history stays.', {
                name: 'home',
              })
            }
          />
        )}
        {screen.name === 'reopen' && current && (
          <Confirm
            title={`Reopen ${current.name}`}
            body="Work can start again. The people, products, and customers that were here stay."
            action="Reopen division"
            busy={busy}
            onBack={() => go({ name: 'division', id: current.id })}
            onSave={() =>
              void run(() => post(`/${current.id}/reopen`), 'Reopened.', {
                name: 'division',
                id: current.id,
              })
            }
          />
        )}
        {screen.name === 'delete' && current && (
          <Confirm
            title={`Delete ${current.name}`}
            body="This division has never been used. Deleting it removes it from the list."
            action="Delete division"
            busy={busy}
            onBack={() => go({ name: 'division', id: current.id })}
            onSave={() =>
              void run(() => post(`/${current.id}/delete`), 'Deleted.', { name: 'home' })
            }
          />
        )}
        {screen.name === 'wizard' && screen.step === 1 && (
          <WizardName
            title={title}
            onTitle={setTitle}
            onBack={() => go({ name: 'home' })}
            onNext={() => go({ name: 'wizard', step: 2 })}
          />
        )}
        {screen.name === 'wizard' && screen.step === 2 && roster && (
          <WizardPeople
            directors={roster.directors}
            field={roster.field}
            leaders={leaders}
            movers={movers}
            personId={personId}
            managerId={managerId}
            onLeaders={setLeaders}
            onMovers={setMovers}
            onPerson={setPersonId}
            onManager={setManagerId}
            onBack={() => go({ name: 'wizard', step: 1 })}
            onNext={() => go({ name: 'wizard', step: 3 })}
          />
        )}
        {screen.name === 'wizard' && screen.step === 3 && roster && (
          <WizardProducts
            products={roster.products}
            picked={productIds}
            onPicked={setProductIds}
            onBack={() => go({ name: 'wizard', step: 2 })}
            onNext={() => go({ name: 'wizard', step: 4 })}
          />
        )}
        {screen.name === 'wizard' && screen.step === 4 && roster && (
          <WizardCustomers
            doctors={roster.doctors}
            chemists={roster.chemists}
            stockists={roster.stockists}
            places={roster.headquarters}
            doctorIds={doctorIds}
            chemistIds={chemistIds}
            stockistIds={stockistIds}
            territoryId={territoryId}
            onDoctors={setDoctorIds}
            onChemists={setChemistIds}
            onStockists={setStockistIds}
            onTerritory={setTerritoryId}
            onBack={() => go({ name: 'wizard', step: 3 })}
            onNext={() => go({ name: 'wizard', step: 5 })}
          />
        )}
        {screen.name === 'wizard' && screen.step === 5 && roster && (
          <Review
            title={title}
            leaders={leaders.map((id) => nameOf(roster.directors, id))}
            placed={movers
              .filter((row) => row.place)
              .map((row) => nameOf(roster.field, row.userId))}
            moving={movers
              .filter((row) => !row.place)
              .map((row) => nameOf(roster.field, row.userId))}
            products={productIds.map((id) => nameOf(roster.products, id))}
            doctors={doctorIds.map((id) => nameOf(roster.doctors, id))}
            chemists={chemistIds.map((id) => nameOf(roster.chemists, id))}
            stockists={stockistIds.map((id) => nameOf(roster.stockists, id))}
            busy={busy}
            onBack={() => go({ name: 'wizard', step: 4 })}
            onCreate={() => void run(createDivision, 'Division created.', { name: 'home' })}
          />
        )}
        {screen.name !== 'home' && screen.name !== 'wizard' && !current && !error && (
          <p className="text-sm text-muted-foreground">Loading this division.</p>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

function available(roster: Roster, detail: Detail, kind: Kind) {
  if (kind === 'doctors') {
    const have = new Set(detail.doctors.map((row) => row.id));
    return roster.doctors.filter((row) => !have.has(row.id));
  }
  if (kind === 'chemists') {
    const have = new Set(detail.chemists.map((row) => row.id));
    return roster.chemists.filter((row) => !have.has(row.id));
  }
  const have = new Set(detail.stockists.map((row) => row.id));
  return roster.stockists.filter((row) => !have.has(row.id));
}

function Home({
  books,
  onOpen,
  onAdd,
}: {
  books: Book[];
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Divisions</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A division is a field force. Open one to see its people, products, doctors, chemists, and
          stockists.
        </p>
      </div>
      {books.length === 0 ? (
        <p className="text-sm text-muted-foreground">No division yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {books.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpen(item.id)}
                className="flex w-full items-center gap-4 rounded-xl bg-[#0F766E] p-5 text-left text-white shadow-[0_12px_28px_-14px_rgba(15,23,42,0.55)] transition hover:-translate-y-0.5"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <Layers className="size-6" aria-hidden />
                </span>
                <span>
                  <span className="block text-lg font-semibold">{item.name}</span>
                  <span className="mt-1 block text-sm text-white/80">
                    {item.code}
                    {item.active ? '' : ' · Closed'}
                  </span>
                  <span className="mt-1 block text-sm text-white/80">
                    {item.fieldPeople} people · {item.products} products · {item.doctors ?? 0}{' '}
                    doctors · {item.chemists ?? 0} chemists · {item.stockists ?? 0} stockists
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" onClick={onAdd}>
        Add a division
      </Button>
    </div>
  );
}

function DivisionHome({
  book,
  onBack,
  onOpen,
  onRename,
  onClose,
  onReopen,
  onDelete,
}: {
  book: Detail;
  onBack: () => void;
  onOpen: (section: 'people' | 'products' | 'doctors' | 'chemists' | 'stockists') => void;
  onRename: () => void;
  onClose: () => void;
  onReopen: () => void;
  onDelete: () => void;
}) {
  const tiles: {
    section: 'people' | 'products' | 'doctors' | 'chemists' | 'stockists';
    label: string;
    count: number;
    icon: LucideIcon;
    className: string;
  }[] = [
    {
      section: 'people',
      label: 'People',
      count: book.people.length,
      icon: Users,
      className: TONE.people,
    },
    {
      section: 'products',
      label: 'Products',
      count: book.productRows.length,
      icon: Boxes,
      className: TONE.products,
    },
    {
      section: 'doctors',
      label: 'Doctors',
      count: book.doctors.length,
      icon: Stethoscope,
      className: TONE.doctors,
    },
    {
      section: 'chemists',
      label: 'Chemists',
      count: book.chemists.length,
      icon: Pill,
      className: TONE.chemists,
    },
    {
      section: 'stockists',
      label: 'Stockists',
      count: book.stockists.length,
      icon: Package,
      className: TONE.stockists,
    },
  ];
  const empty = book.fieldPeople === 0 && book.productRows.length === 0;
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{book.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {book.code} · {book.active ? 'Open for work.' : 'Closed. The history stays.'}
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <li key={tile.section}>
              <button
                type="button"
                onClick={() => onOpen(tile.section)}
                className={`flex h-36 w-full flex-col justify-between rounded-xl p-4 text-left shadow-[0_12px_28px_-14px_rgba(15,23,42,0.55)] transition hover:-translate-y-0.5 ${tile.className}`}
              >
                <Icon className="size-6" aria-hidden />
                <span>
                  <span className="block text-2xl font-semibold tabular-nums">{tile.count}</span>
                  <span className="mt-1 block text-sm font-medium">{tile.label}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Button type="button" variant="outline" onClick={onRename}>
        Rename
      </Button>
      {book.active && empty && (
        <Button type="button" variant="outline" onClick={onClose}>
          Close this division
        </Button>
      )}
      {!book.active && (
        <Button type="button" variant="outline" onClick={onReopen}>
          Reopen this division
        </Button>
      )}
      {book.unused && (
        <Button type="button" variant="outline" onClick={onDelete}>
          Delete this division
        </Button>
      )}
    </div>
  );
}

function People({
  book,
  onBack,
  onPlace,
  onTransfer,
  onGrant,
}: {
  book: Detail;
  onBack: () => void;
  onPlace: () => void;
  onTransfer: (userId: string) => void;
  onGrant: () => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(WINDOW);
  const field = book.people.filter((person) => person.rank >= 1 && person.rank <= 7);
  const { matched, shown } = narrow(
    book.people,
    query,
    limit,
    (person) =>
      `${person.name} ${person.role} ${person.manager ?? ''} ${person.headquarters ?? ''}`,
  );
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">People in {book.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Place is for someone who has never been in a division. Transfer takes someone who is
          already here and moves them into another division. They leave this one. They are not
          copied.
        </p>
      </div>
      {book.active && (
        <div className="flex flex-col gap-2">
          {field.length > 0 && (
            <Button type="button" onClick={() => onTransfer('')}>
              Transfer a person
            </Button>
          )}
          {book.unplaced.length > 0 && book.people.length > 0 && (
            <Button type="button" variant="outline" onClick={onPlace}>
              Place a person
            </Button>
          )}
          {book.directors.some((person) => !person.member) && (
            <Button type="button" variant="outline" onClick={onGrant}>
              Add a director
            </Button>
          )}
        </div>
      )}
      <Search
        value={query}
        onChange={(value) => {
          setQuery(value);
          setLimit(WINDOW);
        }}
        placeholder="Search the people in this division"
      />
      <Count shown={shown.length} total={matched.length} noun="people" />
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {book.people.length === 0 ? 'No one is in this division yet.' : 'No one matches.'}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((person) => {
            const canTransfer = book.active && person.rank >= 1 && person.rank <= 7;
            return (
              <li key={person.id} className={`${BOX} ${TONE.people}`}>
                <div>
                  <span className="block font-medium">{person.name}</span>
                  <span className="mt-1 block text-sm text-white/80">{personLine(person)}</span>
                </div>
                {canTransfer && (
                  <button type="button" className={ON} onClick={() => onTransfer(person.id)}>
                    Transfer
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <More
        shown={shown.length}
        total={matched.length}
        onMore={() => setLimit((n) => n + WINDOW)}
      />
    </div>
  );
}

function Place({
  people,
  managers,
  busy,
  onBack,
  onSave,
}: {
  people: (Named & { role: string })[];
  managers: Person[];
  busy: boolean;
  onBack: () => void;
  onSave: (userId: string, managerId: string) => void;
}) {
  const [userId, setUser] = useState('');
  const [manager, setManager] = useState('');
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(userId, manager);
      }}
    >
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Place a person</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This person has never been in a division. Their manager has to already belong here, and
          they cannot report to themselves.
        </p>
      </div>
      <SearchSelect
        label="Person"
        testId="place-person"
        options={people.map((person) => ({
          id: person.id,
          label: `${person.name} · ${person.role}`,
        }))}
        value={userId ? [userId] : []}
        onChange={(ids) => setUser(ids.at(-1) ?? '')}
        placeholder="Search a person"
      />
      <SearchSelect
        label="Manager"
        testId="place-manager"
        options={managers
          .filter((person) => person.id !== userId)
          .map((person) => ({ id: person.id, label: `${person.name} · ${person.role}` }))}
        value={manager ? [manager] : []}
        onChange={(ids) => setManager(ids.at(-1) ?? '')}
        placeholder="Search their manager"
      />
      <Button type="submit" disabled={busy || !userId || !manager}>
        Place
      </Button>
    </form>
  );
}

function MovePerson({
  people,
  books,
  managers,
  initialUserId,
  busy,
  onBack,
  onSave,
}: {
  people: Person[];
  books: Book[];
  managers: Manager[];
  initialUserId: string;
  busy: boolean;
  onBack: () => void;
  onSave: (userId: string, toDivisionId: string, managerId: string) => void;
}) {
  const [userId, setUser] = useState(initialUserId);
  const [to, setTo] = useState('');
  const [manager, setManager] = useState('');
  const choices = managers.filter((person) => person.divisionId === to && person.id !== userId);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(userId, to, manager);
      }}
    >
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Transfer a person</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          They leave this division and join the one you choose. They are not copied. Finish their
          open DCR, expense, leave, tour plan, and stock statement first. Past work stays here. The
          new manager must already belong to the destination.
        </p>
      </div>
      <SearchSelect
        label="Person"
        testId="move-person"
        options={people.map((person) => ({ id: person.id, label: person.name }))}
        value={userId ? [userId] : []}
        onChange={(ids) => setUser(ids.at(-1) ?? '')}
        placeholder="Search a person"
      />
      <SearchSelect
        label="Destination"
        testId="move-destination"
        options={books.map((item) => ({ id: item.id, label: item.name }))}
        value={to ? [to] : []}
        onChange={(ids) => {
          setTo(ids.at(-1) ?? '');
          setManager('');
        }}
        placeholder="Search a division"
      />
      <SearchSelect
        label="New manager"
        testId="move-manager"
        options={choices.map((person) => ({
          id: person.id,
          label: `${person.name} · ${person.role}`,
        }))}
        value={manager ? [manager] : []}
        onChange={(ids) => setManager(ids.at(-1) ?? '')}
        placeholder="Search a manager"
      />
      <Button type="submit" disabled={busy || !userId || !to || !manager}>
        Transfer
      </Button>
    </form>
  );
}

function Grant({
  directors,
  busy,
  onBack,
  onSave,
}: {
  directors: Named[];
  busy: boolean;
  onBack: () => void;
  onSave: (userId: string) => void;
}) {
  const [userId, setUser] = useState('');
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(userId);
      }}
    >
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Add a director</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A director can belong to more than one division. A field person belongs to one, so they
          are moved instead of added.
        </p>
      </div>
      <SearchSelect
        label="Director"
        testId="grant-director"
        options={optionsOf(directors)}
        value={userId ? [userId] : []}
        onChange={(ids) => setUser(ids.at(-1) ?? '')}
        placeholder="Search a director"
      />
      <Button type="submit" disabled={busy || !userId}>
        Add
      </Button>
    </form>
  );
}

function Products({
  rows,
  open,
  onBack,
  onTransfer,
}: {
  rows: ProductRow[];
  open: boolean;
  onBack: () => void;
  onTransfer: () => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(WINDOW);
  const { matched, shown } = narrow(
    rows,
    query,
    limit,
    (row) => `${row.code} ${row.name} ${row.category ?? ''}`,
  );
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Transfer moves a product into another division. Sales already filed stay here. The next
          sale is counted in the destination. The therapy class stays on the product.
        </p>
      </div>
      {open && rows.length > 0 && (
        <Button type="button" onClick={onTransfer}>
          Transfer a product
        </Button>
      )}
      <Search
        value={query}
        onChange={(value) => {
          setQuery(value);
          setLimit(WINDOW);
        }}
        placeholder="Search the products in this division"
      />
      <Count shown={shown.length} total={matched.length} noun="products" />
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {rows.length === 0 ? 'No products in this division.' : 'No product matches.'}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((row) => (
            <li key={row.id} className={`${BOX} ${TONE.products}`}>
              <span className="block font-medium">
                {row.code} · {row.name}
              </span>
              <span className="mt-2 block text-sm text-white/80">
                {row.category ?? 'No therapy class'}
              </span>
            </li>
          ))}
        </ul>
      )}
      <More
        shown={shown.length}
        total={matched.length}
        onMore={() => setLimit((n) => n + WINDOW)}
      />
    </div>
  );
}

function MoveProduct({
  products,
  books,
  busy,
  onBack,
  onSave,
}: {
  products: ProductRow[];
  books: Book[];
  busy: boolean;
  onBack: () => void;
  onSave: (productId: string, toDivisionId: string) => void;
}) {
  const [productId, setProduct] = useState('');
  const [to, setTo] = useState('');
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(productId, to);
      }}
    >
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Transfer a product</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The product leaves this division. Sales already filed stay here. The next sale is counted
          in the destination.
        </p>
      </div>
      <Finder
        label="Product"
        rows={products.map((row) => ({ id: row.id, name: `${row.code} · ${row.name}` }))}
        onPick={setProduct}
      />
      {productId && (
        <p className="text-sm">
          Selected: {products.find((row) => row.id === productId)?.name ?? productId}
        </p>
      )}
      <SearchSelect
        label="Destination"
        testId="product-destination"
        options={books.map((item) => ({ id: item.id, label: item.name }))}
        value={to ? [to] : []}
        onChange={(ids) => setTo(ids.at(-1) ?? '')}
        placeholder="Search a division"
      />
      <Button type="submit" disabled={busy || !productId || !to}>
        Transfer
      </Button>
    </form>
  );
}

function Customers({
  title,
  rows,
  busy,
  open,
  onBack,
  onAdd,
  onRemove,
}: {
  title: string;
  rows: Customer[];
  busy: boolean;
  open: boolean;
  onBack: () => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(WINDOW);
  const [pending, setPending] = useState<string | null>(null);
  const noun = title.toLowerCase();
  const { matched, shown } = narrow(
    rows,
    query,
    limit,
    (row) => `${row.name} ${row.headquarters ?? ''}`,
  );
  const addLabel =
    title === 'Doctors'
      ? 'Add a doctor'
      : title === 'Chemists'
        ? 'Add a chemist'
        : 'Add a stockist';
  const tone =
    title === 'Doctors' ? TONE.doctors : title === 'Chemists' ? TONE.chemists : TONE.stockists;
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {title === 'Stockists'
            ? 'The firm stays one stockist. This division files its own statement. An open statement has to be finished before the stockist can be removed.'
            : 'This list is who the division already works. Add searches the company, so the button stays here however long the list is. Removing someone does not delete the record.'}
        </p>
      </div>
      {open && (
        <Button type="button" onClick={onAdd}>
          {addLabel}
        </Button>
      )}
      <Search
        value={query}
        onChange={(value) => {
          setQuery(value);
          setLimit(WINDOW);
        }}
        placeholder={`Search the ${noun} in this division`}
      />
      <Count shown={shown.length} total={matched.length} noun={noun} />
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {rows.length === 0 ? `No ${noun} in this division yet.` : 'No match.'}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((row) => (
            <li key={row.id} className={`${BOX} ${tone}`}>
              <div>
                <span className="block font-medium">{row.name}</span>
                {row.headquarters && (
                  <span className="mt-1 block text-sm text-white/80">{row.headquarters}</span>
                )}
              </div>
              {open && pending === row.id ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={ON}
                    disabled={busy}
                    onClick={() => onRemove(row.id)}
                  >
                    Remove
                  </button>
                  <button type="button" className={ON} onClick={() => setPending(null)}>
                    Cancel
                  </button>
                </div>
              ) : (
                open && (
                  <button type="button" className={ON} onClick={() => setPending(row.id)}>
                    Remove
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      <More
        shown={shown.length}
        total={matched.length}
        onMore={() => setLimit((n) => n + WINDOW)}
      />
    </div>
  );
}

function AddCustomer({
  kind,
  rows,
  places,
  busy,
  onBack,
  onSave,
}: {
  kind: Kind;
  rows: Named[];
  places: Named[];
  busy: boolean;
  onBack: () => void;
  onSave: (id: string, territoryId: string) => void;
}) {
  const [picked, setPicked] = useState('');
  const [territory, setTerritory] = useState('');
  const label = KIND_LABEL[kind];
  const chosen = rows.find((row) => row.id === picked);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(picked, territory);
      }}
    >
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Add a {label}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Type the name. The company list stays hidden until you search. This does not copy the
          record. The other division keeps its own calls.
        </p>
      </div>
      <Finder label={label[0]!.toUpperCase() + label.slice(1)} rows={rows} onPick={setPicked} />
      {chosen && <p className="text-sm">Selected: {chosen.name}</p>}
      {kind !== 'stockists' && (
        <SearchSelect
          label="Headquarters"
          testId="assign-hq"
          options={optionsOf(places)}
          value={territory ? [territory] : []}
          onChange={(ids) => setTerritory(ids.at(-1) ?? '')}
          placeholder="Search a headquarters"
        />
      )}
      <Button type="submit" disabled={busy || !picked || (kind !== 'stockists' && !territory)}>
        Add
      </Button>
    </form>
  );
}

function PickList({
  label,
  rows,
  picked,
  onPicked,
}: {
  label: string;
  rows: Named[];
  picked: string[];
  onPicked: (ids: string[]) => void;
}) {
  const chosen = rows.filter((row) => picked.includes(row.id));
  return (
    <div className="flex flex-col gap-2">
      <Finder
        label={label}
        rows={rows.filter((row) => !picked.includes(row.id))}
        onPick={(id) => onPicked([...picked, id])}
      />
      {chosen.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {chosen.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3">
              <span>{row.name}</span>
              <button
                type="button"
                className="text-muted-foreground"
                onClick={() => onPicked(picked.filter((id) => id !== row.id))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Finder({
  label,
  rows,
  onPick,
}: {
  label: string;
  rows: Named[];
  onPick: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(WINDOW);
  const ready = query.trim().length >= 2;
  const { matched, shown } = narrow(rows, query, limit, (row) => row.name);
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      <Search
        value={query}
        onChange={(value) => {
          setQuery(value);
          setLimit(WINDOW);
        }}
        placeholder="Type at least two letters"
      />
      {!ready && (
        <p className="text-sm text-muted-foreground">Type at least two letters of the name.</p>
      )}
      {ready && shown.length === 0 && <p className="text-sm text-muted-foreground">No match.</p>}
      {ready && shown.length > 0 && (
        <>
          <Count shown={shown.length} total={matched.length} noun="matches" />
          <ul className="flex flex-col gap-2">
            {shown.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className="w-full rounded-lg border border-border px-4 py-3 text-left hover:bg-muted/40"
                  onClick={() => onPick(row.id)}
                >
                  {row.name}
                </button>
              </li>
            ))}
          </ul>
          <More
            shown={shown.length}
            total={matched.length}
            onMore={() => setLimit((n) => n + WINDOW)}
          />
        </>
      )}
    </div>
  );
}

function Rename({
  book,
  busy,
  onBack,
  onSave,
}: {
  book: Book;
  busy: boolean;
  onBack: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(book.name);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name);
      }}
    >
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Rename {book.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The name changes everywhere. The short code is taken from the name.
        </p>
      </div>
      <div>
        <Label htmlFor="rename">Name</Label>
        <Input id="rename" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <Button type="submit" disabled={busy}>
        Save name
      </Button>
    </form>
  );
}

function Confirm({
  title,
  body,
  action,
  busy,
  onBack,
  onSave,
}: {
  title: string;
  body: string;
  action: string;
  busy: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      </div>
      <Button type="button" disabled={busy} onClick={onSave}>
        {action}
      </Button>
    </div>
  );
}

function WizardName({
  title,
  onTitle,
  onBack,
  onNext,
}: {
  title: string;
  onTitle: (v: string) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
    >
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Name the division</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This starts empty. Nothing is copied from the division you already have. A short code is
          assigned from the name.
        </p>
      </div>
      <div>
        <Label htmlFor="title">Name</Label>
        <Input id="title" value={title} onChange={(e) => onTitle(e.target.value)} required />
      </div>
      <Button type="submit">Continue</Button>
    </form>
  );
}

function WizardPeople({
  directors,
  field,
  leaders,
  movers,
  personId,
  managerId,
  onLeaders,
  onMovers,
  onPerson,
  onManager,
  onBack,
  onNext,
}: {
  directors: Named[];
  field: FieldPerson[];
  leaders: string[];
  movers: Mover[];
  personId: string;
  managerId: string;
  onLeaders: (ids: string[]) => void;
  onMovers: (rows: Mover[]) => void;
  onPerson: (id: string) => void;
  onManager: (id: string) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const nameOf = (id: string) =>
    directors.find((row) => row.id === id)?.name ?? field.find((row) => row.id === id)?.name ?? id;
  const chosen = field.find((row) => row.id === personId);
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Who leads it</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Add the director first. If you then pick someone who already belongs to a division, they
          are transferred: they leave that division and are not copied. Someone who has never been
          in a division is placed. Their manager is the director you add here.
        </p>
      </div>
      <SearchSelect
        label="Director"
        testId="wizard-leader"
        options={optionsOf(directors)}
        value={[]}
        onChange={(ids) => {
          const id = ids.at(-1);
          if (id && !leaders.includes(id)) onLeaders([...leaders, id]);
        }}
        placeholder="Search a director"
      />
      <ul className="flex flex-col gap-1 text-sm">
        {leaders.map((id) => (
          <li key={id} className="flex items-center justify-between">
            {nameOf(id)}
            <button
              type="button"
              className="text-muted-foreground"
              onClick={() => onLeaders(leaders.filter((item) => item !== id))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {leaders.length > 0 && (
        <>
          <SearchSelect
            label="Person"
            testId="wizard-person"
            options={field
              .filter((person) => !movers.some((row) => row.userId === person.id))
              .map((person) => ({
                id: person.id,
                label: person.divisionName
                  ? `${person.name} · in ${person.divisionName}`
                  : `${person.name} · not in a division`,
              }))}
            value={personId ? [personId] : []}
            onChange={(ids) => onPerson(ids.at(-1) ?? '')}
            placeholder="Search a person"
          />
          <SearchSelect
            label="Manager"
            testId="wizard-manager"
            options={leaders.map((id) => ({ id, label: nameOf(id) }))}
            value={managerId ? [managerId] : []}
            onChange={(ids) => onManager(ids.at(-1) ?? '')}
            placeholder="Search their manager"
          />
          <Button
            type="button"
            variant="outline"
            disabled={!personId || !managerId}
            onClick={() => {
              if (!movers.some((row) => row.userId === personId)) {
                onMovers([...movers, { userId: personId, managerId, place: !chosen?.divisionId }]);
              }
              onPerson('');
              onManager('');
            }}
          >
            {chosen?.divisionId ? 'Move this person' : 'Place this person'}
          </Button>
          <ul className="flex flex-col gap-1 text-sm">
            {movers.map((row) => (
              <li key={row.userId}>
                {nameOf(row.userId)} {row.place ? 'is placed and' : 'is transferred and'} reports to{' '}
                {nameOf(row.managerId)}
              </li>
            ))}
          </ul>
        </>
      )}
      <Button type="button" disabled={leaders.length === 0} onClick={onNext}>
        Continue
      </Button>
    </div>
  );
}

function WizardProducts({
  products,
  picked,
  onPicked,
  onBack,
  onNext,
}: {
  products: (ProductRow & { divisionId: string })[];
  picked: string[];
  onPicked: (ids: string[]) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Which products are transferred</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A product you pick leaves its current division. It is not copied. Sales already filed stay
          where they were filed. You can skip this.
        </p>
      </div>
      <PickList
        label="Product"
        rows={products.map((row) => ({ id: row.id, name: `${row.code} · ${row.name}` }))}
        picked={picked}
        onPicked={onPicked}
      />
      <Button type="button" onClick={onNext}>
        Continue
      </Button>
    </div>
  );
}

function WizardCustomers({
  doctors,
  chemists,
  stockists,
  places,
  doctorIds,
  chemistIds,
  stockistIds,
  territoryId,
  onDoctors,
  onChemists,
  onStockists,
  onTerritory,
  onBack,
  onNext,
}: {
  doctors: Named[];
  chemists: Named[];
  stockists: Named[];
  places: Named[];
  doctorIds: string[];
  chemistIds: string[];
  stockistIds: string[];
  territoryId: string;
  onDoctors: (ids: string[]) => void;
  onChemists: (ids: string[]) => void;
  onStockists: (ids: string[]) => void;
  onTerritory: (id: string) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const needsHq = doctorIds.length > 0 || chemistIds.length > 0;
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Who they will call on</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Assigning a doctor, chemist, or stockist does not copy them. The other division keeps its
          own calls. A stockist stays one firm and files a statement for this division. You can skip
          this.
        </p>
      </div>
      <PickList label="Doctors" rows={doctors} picked={doctorIds} onPicked={onDoctors} />
      <PickList label="Chemists" rows={chemists} picked={chemistIds} onPicked={onChemists} />
      <PickList label="Stockists" rows={stockists} picked={stockistIds} onPicked={onStockists} />
      {needsHq && (
        <SearchSelect
          label="Headquarters"
          testId="wizard-hq"
          options={optionsOf(places)}
          value={territoryId ? [territoryId] : []}
          onChange={(ids) => onTerritory(ids.at(-1) ?? '')}
          placeholder="Search a headquarters"
        />
      )}
      <Button type="button" disabled={needsHq && !territoryId} onClick={onNext}>
        Continue
      </Button>
    </div>
  );
}

function Review({
  title,
  leaders,
  placed,
  moving,
  products,
  doctors,
  chemists,
  stockists,
  busy,
  onBack,
  onCreate,
}: {
  title: string;
  leaders: string[];
  placed: string[];
  moving: string[];
  products: string[];
  doctors: string[];
  chemists: string[];
  stockists: string[];
  busy: boolean;
  onBack: () => void;
  onCreate: () => void;
}) {
  const line = (label: string, items: string[]) =>
    `${label}: ${items.length ? items.join(', ') : 'None'}`;
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Review {title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A short code is assigned from the name. Creating this saves the division and the moves
          below. A person with open work cannot move until that work is finished.
        </p>
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        <li>{line('Directors', leaders)}</li>
        <li>{line('People placed', placed)}</li>
        <li>{line('People transferred', moving)}</li>
        <li>{line('Products', products)}</li>
        <li>{line('Doctors', doctors)}</li>
        <li>{line('Chemists', chemists)}</li>
        <li>{line('Stockists', stockists)}</li>
      </ul>
      <Button type="button" disabled={busy} onClick={onCreate}>
        {busy ? 'Creating…' : 'Create division'}
      </Button>
    </div>
  );
}

function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
    />
  );
}

function Count({ shown, total, noun }: { shown: number; total: number; noun: string }) {
  if (total === 0) return null;
  const text =
    shown < total ? `Showing ${shown} of ${total} ${noun}.` : `${total} ${noun} in this division.`;
  return <p className="text-sm text-muted-foreground">{text}</p>;
}

function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (shown >= total) return null;
  return (
    <Button type="button" variant="outline" onClick={onMore}>
      Load more
    </Button>
  );
}

function TransferWait({
  subject,
  division,
  onBack,
  onAdd,
}: {
  subject: 'person' | 'product';
  division: string;
  onBack: () => void;
  onAdd: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Transfer a {subject === 'person' ? 'person' : 'product'}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {subject === 'person'
            ? `A person already in ${division} would leave it and join the other division. They are not copied, and their past work stays here.`
            : `A product in ${division} would leave it. Sales already filed stay here.`}{' '}
          There is no other division yet, so there is nowhere to transfer them.
        </p>
      </div>
      <Button type="button" onClick={onAdd}>
        Add a division
      </Button>
    </div>
  );
}

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-fit text-sm text-muted-foreground">
      Back
    </button>
  );
}
