'use client';

import { useCallback, useEffect, useState } from 'react';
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
  | { name: 'add'; id: string; kind: Kind };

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
  return `${screen.name}-${screen.id}`;
}

function personLine(person: Person) {
  const manager = person.manager ? `Reports to ${person.manager}` : 'No manager';
  const hq = person.headquarters ?? 'No headquarters';
  return `${person.role} · ${manager} · ${hq}`;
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

  const load = useCallback(async () => {
    const json = (await read('/v1/division-books')) as { items?: Book[] };
    setBooks(json.items ?? []);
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
        className="mx-auto flex w-full max-w-xl flex-col gap-6"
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
            canMove={others(current.id).length > 0}
            onBack={() => go({ name: 'division', id: current.id })}
            onPlace={() => go({ name: 'place', id: current.id })}
            onMove={() => go({ name: 'move-person', id: current.id })}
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
            busy={busy}
            onBack={() => go({ name: 'people', id: current.id })}
            onSave={(userId, toDivisionId, manager) =>
              void run(
                () => post('/transfer-person', { userId, toDivisionId, managerId: manager }),
                'Moved. Their past work stays here.',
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
            canMove={others(current.id).length > 0 && current.active}
            onBack={() => go({ name: 'division', id: current.id })}
            onMove={() => go({ name: 'move-product', id: current.id })}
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
                className="w-full rounded-lg border border-border bg-card px-4 py-4 text-left transition-colors hover:bg-muted/40"
              >
                <span className="block font-medium">{item.name}</span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {item.code} · {item.fieldPeople} field{' '}
                  {item.fieldPeople === 1 ? 'person' : 'people'} · {item.products} products
                  {item.active ? '' : ' · Closed'}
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
  const sections: ['people' | 'products' | 'doctors' | 'chemists' | 'stockists', string, number][] =
    [
      ['people', 'People', book.people.length],
      ['products', 'Products', book.productRows.length],
      ['doctors', 'Doctors', book.doctors.length],
      ['chemists', 'Chemists', book.chemists.length],
      ['stockists', 'Stockists', book.stockists.length],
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
      <ul className="flex flex-col gap-3">
        {sections.map(([section, label, count]) => (
          <li key={section}>
            <button
              type="button"
              onClick={() => onOpen(section)}
              className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-4 py-4 text-left transition-colors hover:bg-muted/40"
            >
              <span className="font-medium">{label}</span>
              <span className="text-sm text-muted-foreground">{count}</span>
            </button>
          </li>
        ))}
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
  canMove,
  onBack,
  onPlace,
  onMove,
  onGrant,
}: {
  book: Detail;
  canMove: boolean;
  onBack: () => void;
  onPlace: () => void;
  onMove: () => void;
  onGrant: () => void;
}) {
  const field = book.people.filter((person) => person.rank >= 1 && person.rank <= 7);
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">People in {book.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Field people belong to one division. A director can belong to more than one. HR and the
          distribution head are company-wide, so they are not listed here.
        </p>
      </div>
      {book.people.length === 0 ? (
        <p className="text-sm text-muted-foreground">No one is in this division yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {book.people.map((person) => (
            <li key={person.id} className="rounded-lg border border-border px-4 py-3">
              <span className="block font-medium">{person.name}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{personLine(person)}</span>
            </li>
          ))}
        </ul>
      )}
      {book.active && book.directors.some((person) => !person.member) && (
        <Button type="button" variant="outline" onClick={onGrant}>
          Add a director
        </Button>
      )}
      {book.active && book.unplaced.length > 0 && book.people.length > 0 && (
        <Button type="button" variant="outline" onClick={onPlace}>
          Place a person
        </Button>
      )}
      {book.active && canMove && field.length > 0 && (
        <Button type="button" variant="outline" onClick={onMove}>
          Move a person
        </Button>
      )}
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
  busy,
  onBack,
  onSave,
}: {
  people: Person[];
  books: Book[];
  managers: Manager[];
  busy: boolean;
  onBack: () => void;
  onSave: (userId: string, toDivisionId: string, managerId: string) => void;
}) {
  const [userId, setUser] = useState('');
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
        <h1 className="text-2xl font-semibold tracking-tight">Move a person</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Finish their open DCR, expense, leave, tour plan, and stock statement first. Past work
          stays in this division. The new manager must already belong to the destination and be in
          its sales line.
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
        Move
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
  canMove,
  onBack,
  onMove,
}: {
  rows: ProductRow[];
  canMove: boolean;
  onBack: () => void;
  onMove: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sales already filed stay in this division. Moving a product changes where the next sale is
          counted. The therapy class stays on the product.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No products in this division.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border border-border px-4 py-3">
              <span className="block font-medium">
                {row.code} · {row.name}
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {row.category ?? 'No therapy class'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {canMove && rows.length > 0 && (
        <Button type="button" variant="outline" onClick={onMove}>
          Move a product
        </Button>
      )}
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
        <h1 className="text-2xl font-semibold tracking-tight">Move a product</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Future sales use the destination. Sales already filed stay in this division.
        </p>
      </div>
      <SearchSelect
        label="Product"
        testId="move-product"
        options={products.map((row) => ({ id: row.id, label: `${row.code} · ${row.name}` }))}
        value={productId ? [productId] : []}
        onChange={(ids) => setProduct(ids.at(-1) ?? '')}
        placeholder="Search a product"
      />
      <SearchSelect
        label="Destination"
        testId="product-destination"
        options={books.map((item) => ({ id: item.id, label: item.name }))}
        value={to ? [to] : []}
        onChange={(ids) => setTo(ids.at(-1) ?? '')}
        placeholder="Search a division"
      />
      <Button type="submit" disabled={busy || !productId || !to}>
        Move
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
  const [pending, setPending] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {title === 'Stockists'
            ? 'The firm stays one stockist. This division files its own statement. An open statement has to be finished before the stockist can be removed.'
            : 'The customer stays one record and can be worked by more than one division. Each division keeps its own calls.'}
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">None in this division yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border border-border px-4 py-3">
              <span className="block font-medium">{row.name}</span>
              {row.headquarters && (
                <span className="mt-1 block text-sm text-muted-foreground">{row.headquarters}</span>
              )}
              {open && pending === row.id ? (
                <div className="mt-3 flex gap-2">
                  <Button type="button" disabled={busy} onClick={() => onRemove(row.id)}>
                    Remove
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setPending(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                open && (
                  <button
                    type="button"
                    className="mt-2 text-sm text-muted-foreground"
                    onClick={() => setPending(row.id)}
                  >
                    Remove
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <Button type="button" variant="outline" onClick={onAdd}>
          Add {title === 'Doctors' ? 'a doctor' : title === 'Chemists' ? 'a chemist' : 'a stockist'}
        </Button>
      )}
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
          This does not copy the record. The other division keeps its own calls.
        </p>
      </div>
      <SearchSelect
        label={label[0]!.toUpperCase() + label.slice(1)}
        testId={`assign-${kind}`}
        options={optionsOf(rows)}
        value={picked ? [picked] : []}
        onChange={(ids) => setPicked(ids.at(-1) ?? '')}
        placeholder={`Search a ${label}`}
      />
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
          Add the director first. A person already in a division is moved. A person who has never
          been in one is placed. Their manager is the director you add here.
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
                {nameOf(row.userId)} {row.place ? 'is placed and' : 'moves and'} reports to{' '}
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
        <h1 className="text-2xl font-semibold tracking-tight">Which products move</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Products you leave out stay where they are. Sales already filed stay where they were
          filed. You can skip this.
        </p>
      </div>
      <SearchSelect
        label="Product"
        testId="wizard-products"
        multiple
        options={products.map((row) => ({ id: row.id, label: `${row.code} · ${row.name}` }))}
        value={picked}
        onChange={onPicked}
        placeholder="Search products"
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
      <SearchSelect
        label="Doctors"
        testId="wizard-doctors"
        multiple
        options={optionsOf(doctors)}
        value={doctorIds}
        onChange={onDoctors}
        placeholder="Search doctors"
      />
      <SearchSelect
        label="Chemists"
        testId="wizard-chemists"
        multiple
        options={optionsOf(chemists)}
        value={chemistIds}
        onChange={onChemists}
        placeholder="Search chemists"
      />
      <SearchSelect
        label="Stockists"
        testId="wizard-stockists"
        multiple
        options={optionsOf(stockists)}
        value={stockistIds}
        onChange={onStockists}
        placeholder="Search stockists"
      />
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
        <li>{line('People moving', moving)}</li>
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

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-fit text-sm text-muted-foreground">
      Back
    </button>
  );
}
