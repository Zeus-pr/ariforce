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
type Option = { id: string; name: string };
type Mover = { userId: string; managerId: string };
type Screen =
  | { name: 'home' }
  | { name: 'division'; id: string }
  | { name: 'rename'; id: string }
  | { name: 'move-person'; id: string }
  | { name: 'move-product'; id: string }
  | { name: 'assign'; id: string; kind: 'doctors' | 'chemists' | 'stockists' }
  | { name: 'close'; id: string }
  | { name: 'wizard'; step: 1 | 2 | 3 | 4 | 5 };

const WIZARD = ['Name', 'People', 'Products', 'Customers', 'Review'] as const;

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

function optionsOf(rows: Option[]) {
  return rows.map((row) => ({ id: row.id, label: row.name }));
}

export function DivisionsDesk() {
  const reduce = useReducedMotion();
  const [books, setBooks] = useState<Book[]>([]);
  const [people, setPeople] = useState<Option[]>([]);
  const [products, setProducts] = useState<Option[]>([]);
  const [doctors, setDoctors] = useState<Option[]>([]);
  const [chemists, setChemists] = useState<Option[]>([]);
  const [stockists, setStockists] = useState<Option[]>([]);
  const [places, setPlaces] = useState<Option[]>([]);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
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
    const res = await fetch(`${API_URL}/v1/division-books`, { credentials: 'include' });
    const json = (await res.json()) as { items?: Book[]; error?: { message?: string } };
    if (!res.ok) throw new Error(json.error?.message || 'The division list did not load.');
    setBooks(json.items ?? []);
  }, []);

  useEffect(() => {
    void load().catch((e: Error) => setError(e.message));
    const take = (path: string, setter: (rows: Option[]) => void) => {
      void (async () => {
        const rows: Option[] = [];
        let cursor: string | null = null;
        do {
          const query = new URLSearchParams({ limit: '100', sort: 'name' });
          if (cursor) query.set('cursor', cursor);
          const res = await fetch(`${API_URL}${path}?${query}`, { credentials: 'include' });
          const json = (await res.json()) as {
            items?: { id: string; name: string }[];
            nextCursor?: string | null;
          };
          rows.push(...(json.items ?? []).map((row) => ({ id: row.id, name: row.name })));
          cursor = json.nextCursor ?? null;
        } while (cursor);
        setter(rows);
      })().catch(() => setter([]));
    };
    take('/v1/users', setPeople);
    take('/v1/products', setProducts);
    take('/v1/doctors', setDoctors);
    take('/v1/chemists', setChemists);
    take('/v1/stockists', setStockists);
    take('/v1/territories', setPlaces);
  }, [load]);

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
      toast.success(done);
      go(next);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (rows: Option[], id: string) => rows.find((row) => row.id === id)?.name ?? id;
  const book = (id: string) => books.find((item) => item.id === id);
  const resetWizard = () => {
    setCode('');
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
    const created = await post('', { code, name: title });
    const id = created.id;
    if (!id) throw new Error('The division was not created.');
    for (const leader of leaders) await post(`/${id}/grant`, { userId: leader });
    for (const mover of movers) {
      await post('/transfer-person', {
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

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={
          screen.name === 'wizard'
            ? `wizard-${screen.step}`
            : screen.name + ('id' in screen ? screen.id : '')
        }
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
        {screen.name === 'division' && book(screen.id) && (
          <DivisionHome
            book={book(screen.id)!}
            alone={books.length < 2}
            onBack={() => go({ name: 'home' })}
            onRename={() => go({ name: 'rename', id: screen.id })}
            onMovePerson={() => go({ name: 'move-person', id: screen.id })}
            onMoveProduct={() => go({ name: 'move-product', id: screen.id })}
            onAssign={(kind) => go({ name: 'assign', id: screen.id, kind })}
            onClose={() => go({ name: 'close', id: screen.id })}
          />
        )}
        {screen.name === 'rename' && book(screen.id) && (
          <Rename
            book={book(screen.id)!}
            busy={busy}
            onBack={() => go({ name: 'division', id: screen.id })}
            onSave={(name) =>
              void run(() => post(`/${screen.id}/rename`, { name }), 'The name is updated.', {
                name: 'division',
                id: screen.id,
              })
            }
          />
        )}
        {screen.name === 'move-person' && (
          <MovePerson
            people={people}
            books={books.filter((item) => item.id !== screen.id)}
            busy={busy}
            onBack={() => go({ name: 'division', id: screen.id })}
            onSave={(userId, toDivisionId, nextManager) =>
              void run(
                () => post('/transfer-person', { userId, toDivisionId, managerId: nextManager }),
                'Transferred. Work already filed stays here.',
                { name: 'division', id: screen.id },
              )
            }
          />
        )}
        {screen.name === 'move-product' && (
          <MoveProduct
            products={products}
            books={books.filter((item) => item.id !== screen.id)}
            busy={busy}
            onBack={() => go({ name: 'division', id: screen.id })}
            onSave={(productId, toDivisionId) =>
              void run(
                () => post('/move-product', { productId, toDivisionId }),
                'Future sales use the new division. Sales already filed stay here.',
                { name: 'division', id: screen.id },
              )
            }
          />
        )}
        {screen.name === 'assign' && (
          <Assign
            kind={screen.kind}
            people={
              screen.kind === 'doctors'
                ? doctors
                : screen.kind === 'chemists'
                  ? chemists
                  : stockists
            }
            places={places}
            busy={busy}
            onBack={() => go({ name: 'division', id: screen.id })}
            onSave={(picked, territory) =>
              void run(
                async () => {
                  if (screen.kind === 'stockists') {
                    await post('/stockists/link', { stockistId: picked, divisionId: screen.id });
                    return;
                  }
                  await post(`/${screen.kind}/${picked}/cover`, {
                    divisionId: screen.id,
                    territoryId: territory,
                  });
                },
                'Assigned to this division.',
                { name: 'division', id: screen.id },
              )
            }
          />
        )}
        {screen.name === 'close' && book(screen.id) && (
          <Close
            book={book(screen.id)!}
            busy={busy}
            onBack={() => go({ name: 'division', id: screen.id })}
            onSave={() =>
              void run(() => post(`/${screen.id}/close`), 'Closed. The history stays.', {
                name: 'home',
              })
            }
          />
        )}
        {screen.name === 'wizard' && screen.step === 1 && (
          <WizardName
            code={code}
            title={title}
            onCode={setCode}
            onTitle={setTitle}
            onBack={() => go({ name: 'home' })}
            onNext={() => go({ name: 'wizard', step: 2 })}
          />
        )}
        {screen.name === 'wizard' && screen.step === 2 && (
          <WizardPeople
            people={people}
            leaders={leaders}
            movers={movers}
            personId={personId}
            managerId={managerId}
            nameOf={(id) => nameOf(people, id)}
            onLeaders={setLeaders}
            onMovers={setMovers}
            onPerson={setPersonId}
            onManager={setManagerId}
            onBack={() => go({ name: 'wizard', step: 1 })}
            onNext={() => go({ name: 'wizard', step: 3 })}
          />
        )}
        {screen.name === 'wizard' && screen.step === 3 && (
          <WizardProducts
            products={products}
            picked={productIds}
            onPicked={setProductIds}
            nameOf={(id) => nameOf(products, id)}
            onBack={() => go({ name: 'wizard', step: 2 })}
            onNext={() => go({ name: 'wizard', step: 4 })}
          />
        )}
        {screen.name === 'wizard' && screen.step === 4 && (
          <WizardCustomers
            doctors={doctors}
            chemists={chemists}
            stockists={stockists}
            places={places}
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
        {screen.name === 'wizard' && screen.step === 5 && (
          <Review
            title={title}
            code={code}
            leaders={leaders.map((id) => nameOf(people, id))}
            movers={movers.map((mover) => nameOf(people, mover.userId))}
            products={productIds.map((id) => nameOf(products, id))}
            doctors={doctorIds.map((id) => nameOf(doctors, id))}
            chemists={chemistIds.map((id) => nameOf(chemists, id))}
            stockists={stockistIds.map((id) => nameOf(stockists, id))}
            busy={busy}
            onBack={() => go({ name: 'wizard', step: 4 })}
            onCreate={() =>
              void run(createDivision, `${title} is ready.`, { name: 'home' }).then(() =>
                resetWizard(),
              )
            }
          />
        )}
      </motion.div>
    </AnimatePresence>
  );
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
          A division is a field force. The products you sell today sit in one division. You can
          rename it, or add another field force when you are ready.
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
  alone,
  onBack,
  onRename,
  onMovePerson,
  onMoveProduct,
  onAssign,
  onClose,
}: {
  book: Book;
  alone: boolean;
  onBack: () => void;
  onRename: () => void;
  onMovePerson: () => void;
  onMoveProduct: () => void;
  onAssign: (kind: 'doctors' | 'chemists' | 'stockists') => void;
  onClose: () => void;
}) {
  const actions = [
    ['Rename', onRename],
    ...(!alone
      ? [
          ['Move a person', onMovePerson],
          ['Move a product', onMoveProduct],
          ['Add a doctor', () => onAssign('doctors')],
          ['Add a chemist', () => onAssign('chemists')],
          ['Add a stockist', () => onAssign('stockists')],
        ]
      : []),
  ] as [string, () => void][];
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{book.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {book.code} · {book.fieldPeople} field {book.fieldPeople === 1 ? 'person' : 'people'} ·{' '}
          {book.products} products. {book.active ? 'Open for work.' : 'Closed. The history stays.'}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        {actions.map(([label, action]) => (
          <Button key={label} type="button" variant="outline" onClick={action}>
            {label}
          </Button>
        ))}
        {!alone && book.fieldPeople === 0 && book.products === 0 && (
          <Button type="button" variant="outline" onClick={onClose}>
            Close this division
          </Button>
        )}
      </div>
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
          The name changes everywhere. The code {book.code} stays, because imports use it.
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

function MovePerson({
  people,
  books,
  busy,
  onBack,
  onSave,
}: {
  people: Option[];
  books: Book[];
  busy: boolean;
  onBack: () => void;
  onSave: (userId: string, toDivisionId: string, managerId: string) => void;
}) {
  const [userId, setUser] = useState('');
  const [to, setTo] = useState('');
  const [manager, setManager] = useState('');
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
          stays in this division. The new manager must already belong to the destination.
        </p>
      </div>
      <SearchSelect
        label="Person"
        testId="move-person"
        options={optionsOf(people)}
        value={userId ? [userId] : []}
        onChange={(ids) => setUser(ids.at(-1) ?? '')}
        placeholder="Search a person"
      />
      <SearchSelect
        label="Destination"
        testId="move-destination"
        options={books.map((item) => ({ id: item.id, label: item.name }))}
        value={to ? [to] : []}
        onChange={(ids) => setTo(ids.at(-1) ?? '')}
        placeholder="Search a division"
      />
      <SearchSelect
        label="New manager"
        testId="move-manager"
        options={optionsOf(people)}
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

function MoveProduct({
  products,
  books,
  busy,
  onBack,
  onSave,
}: {
  products: Option[];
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
          Future sales use the destination. Sales already filed stay in this division. The therapy
          category stays on the product.
        </p>
      </div>
      <SearchSelect
        label="Product"
        testId="move-product"
        options={optionsOf(products)}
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

function Assign({
  kind,
  people,
  places,
  busy,
  onBack,
  onSave,
}: {
  kind: 'doctors' | 'chemists' | 'stockists';
  people: Option[];
  places: Option[];
  busy: boolean;
  onBack: () => void;
  onSave: (id: string, territoryId: string) => void;
}) {
  const [picked, setPicked] = useState('');
  const [territory, setTerritory] = useState('');
  const label = kind === 'doctors' ? 'Doctor' : kind === 'chemists' ? 'Chemist' : 'Stockist';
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
        <h1 className="text-2xl font-semibold tracking-tight">Add a {label.toLowerCase()}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This does not copy the record. The other division keeps its own calls.
        </p>
      </div>
      <SearchSelect
        label={label}
        testId={`assign-${kind}`}
        options={optionsOf(people)}
        value={picked ? [picked] : []}
        onChange={(ids) => setPicked(ids.at(-1) ?? '')}
        placeholder={`Search a ${label.toLowerCase()}`}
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

function Close({
  book,
  busy,
  onBack,
  onSave,
}: {
  book: Book;
  busy: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Close {book.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          New work stops. Calls, sales, and statements already filed stay. You can reopen it from
          the division list.
        </p>
      </div>
      <Button type="button" disabled={busy} onClick={onSave}>
        Close division
      </Button>
    </div>
  );
}

function WizardName({
  code,
  title,
  onCode,
  onTitle,
  onBack,
  onNext,
}: {
  code: string;
  title: string;
  onCode: (v: string) => void;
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
          This starts empty. Nothing is copied from the division you already have. The code never
          changes after this step.
        </p>
      </div>
      <div>
        <Label htmlFor="code">Code</Label>
        <Input id="code" value={code} onChange={(e) => onCode(e.target.value)} required />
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
  people,
  leaders,
  movers,
  personId,
  managerId,
  nameOf,
  onLeaders,
  onMovers,
  onPerson,
  onManager,
  onBack,
  onNext,
}: {
  people: Option[];
  leaders: string[];
  movers: Mover[];
  personId: string;
  managerId: string;
  nameOf: (id: string) => string;
  onLeaders: (ids: string[]) => void;
  onMovers: (rows: Mover[]) => void;
  onPerson: (id: string) => void;
  onManager: (id: string) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const managers = [...leaders, ...movers.map((row) => row.userId)];
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Who leads it</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Add the director first. Field people move after that, and their past work stays where it
          was filed.
        </p>
      </div>
      <SearchSelect
        label="Director"
        testId="wizard-leader"
        options={optionsOf(people)}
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
            options={optionsOf(people)}
            value={personId ? [personId] : []}
            onChange={(ids) => onPerson(ids.at(-1) ?? '')}
            placeholder="Search a person"
          />
          <SearchSelect
            label="Manager"
            testId="wizard-manager"
            options={managers.map((id) => ({ id, label: nameOf(id) }))}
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
                onMovers([...movers, { userId: personId, managerId }]);
              }
              onPerson('');
              onManager('');
            }}
          >
            Add this person
          </Button>
          <ul className="flex flex-col gap-1 text-sm">
            {movers.map((row) => (
              <li key={row.userId}>
                {nameOf(row.userId)} reports to {nameOf(row.managerId)}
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
  nameOf,
  onBack,
  onNext,
}: {
  products: Option[];
  picked: string[];
  onPicked: (ids: string[]) => void;
  nameOf: (id: string) => string;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Back onClick={onBack} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Which products move</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Products you leave out stay in the current division. Sales already filed stay where they
          were filed. You can also skip this and add products later.
        </p>
      </div>
      <SearchSelect
        label="Product"
        testId="wizard-products"
        multiple
        options={optionsOf(products)}
        value={picked}
        onChange={onPicked}
        placeholder="Search products"
      />
      <p className="text-sm text-muted-foreground">
        {picked.length === 0 ? 'None selected.' : picked.map(nameOf).join(', ')}
      </p>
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
  doctors: Option[];
  chemists: Option[];
  stockists: Option[];
  places: Option[];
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
          own calls. You can skip this.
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
  code,
  leaders,
  movers,
  products,
  doctors,
  chemists,
  stockists,
  busy,
  onBack,
  onCreate,
}: {
  title: string;
  code: string;
  leaders: string[];
  movers: string[];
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
          Code {code}. Creating this saves the division and the moves below.
        </p>
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        <li>{line('Directors', leaders)}</li>
        <li>{line('People moving', movers)}</li>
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
