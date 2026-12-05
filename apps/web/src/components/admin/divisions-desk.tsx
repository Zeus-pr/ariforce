'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Button } from '@ariforce/ui/components/button';
import { Input } from '@ariforce/ui/components/input';
import { Label } from '@ariforce/ui/components/label';
import { toast } from '@ariforce/ui/components/sonner';
import { api, API_URL, toApiError } from '@/lib/api';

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

async function post(path: string, body?: unknown) {
  const res = await fetch(`${API_URL}/v1/division-books${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const json = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  };
  if (!res.ok) throw json;
  return json;
}

function message(e: unknown) {
  return toApiError(e).message || 'That did not work. Try again.';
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
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`${API_URL}/v1/division-books`, { credentials: 'include' });
    const json = (await res.json()) as { items?: Book[]; error?: { message?: string } };
    if (!res.ok) throw new Error(json.error?.message || 'The division list did not load.');
    setBooks(json.items ?? []);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load().catch((e: Error) => toast.error(e.message));
    const take = (r: { data?: unknown }) =>
      ((r.data as { items?: { id: string; name: string }[] } | undefined)?.items ?? []).map(
        (x) => ({ id: x.id, name: x.name }),
      );
    void api
      .GET('/v1/users', { params: { query: { limit: 100, sort: 'name' } } })
      .then((r) => setPeople(take(r)));
    void api
      .GET('/v1/products', { params: { query: { limit: 100, sort: 'name' } } })
      .then((r) => setProducts(take(r)));
    void api
      .GET('/v1/doctors', { params: { query: { limit: 100, sort: 'name' } } })
      .then((r) => setDoctors(take(r)));
    void api
      .GET('/v1/chemists', { params: { query: { limit: 100, sort: 'name' } } })
      .then((r) => setChemists(take(r)));
    void api
      .GET('/v1/stockists', { params: { query: { limit: 100, sort: 'name' } } })
      .then((r) => setStockists(take(r)));
    void api
      .GET('/v1/territories', { params: { query: { limit: 200, sort: 'name' } } })
      .then((r) => setPlaces(take(r)));
  }, [load]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      await load();
      toast.success(done);
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };

  const divisions = books.map((b) => ({ id: b.id, name: b.name }));

  return (
    <div className="flex flex-col gap-10">
      <Gather busy={busy} run={run} />
      <Create busy={busy} run={run} />
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">The field forces</h2>
        {loaded && books.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing here yet. Gather the products you already sell into one division, or create a
            new field force.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {books.map((book, i) => (
              <motion.li
                key={book.id}
                className="rounded-lg border border-border bg-card px-4 py-3"
                initial={reduce ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.32,
                  ease: [0.22, 1, 0.36, 1],
                  delay: reduce ? 0 : i * 0.04,
                }}
              >
                <BookRow book={book} busy={busy} run={run} />
              </motion.li>
            ))}
          </ul>
        )}
      </section>
      <Place people={people} divisions={divisions} busy={busy} run={run} />
      <Transfer people={people} divisions={divisions} busy={busy} run={run} />
      <Move products={products} divisions={divisions} busy={busy} run={run} />
      <Grant people={people} divisions={divisions} busy={busy} run={run} />
      <Cover
        label="Doctor"
        hint="The doctor stays one person. This division can call on them. The other division’s calls stay where they were."
        options={doctors}
        divisions={divisions}
        places={places}
        busy={busy}
        run={run}
        path="doctors"
      />
      <Cover
        label="Chemist"
        hint="Same chemist, a separate assignment. Removing it stops future calls. Past calls stay."
        options={chemists}
        divisions={divisions}
        places={places}
        busy={busy}
        run={run}
        path="chemists"
      />
      <Stockist stockists={stockists} divisions={divisions} busy={busy} run={run} />
    </div>
  );
}

function BookRow({
  book,
  busy,
  run,
}: {
  book: Book;
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(book.name);
  const sentence = book.active
    ? `${book.fieldPeople} field ${book.fieldPeople === 1 ? 'person' : 'people'}, ${book.products} active ${book.products === 1 ? 'product' : 'products'}.`
    : 'Closed. History stays. New work is refused until you reopen it.';
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <p className="font-medium">
          {book.name} <span className="font-normal text-muted-foreground">{book.code}</span>
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {book.active ? 'Open' : 'Closed'}
          {book.signupOpen ? ' · people can sign up here' : ''}
          {' · '}
          {sentence}
        </p>
        {renaming ? (
          <form
            className="mt-3 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => post(`/${book.id}/rename`, { name }), 'The name is updated.').then(
                () => setRenaming(false),
              );
            }}
          >
            <Label className="sr-only" htmlFor={`rename-${book.id}`}>
              New name
            </Label>
            <Input
              id={`rename-${book.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Button type="submit" disabled={busy}>
              Save name
            </Button>
            <Button type="button" variant="outline" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </form>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => setRenaming(true)}>
          Rename
        </Button>
        {book.active ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(
                () => post(`/${book.id}/close`),
                'Closed. Move people and products out first if this was refused.',
              )
            }
          >
            Close
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(() => post(`/${book.id}/reopen`), 'The division is open again.')
            }
          >
            Reopen
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run(
              () => post(`/${book.id}/delete`),
              'Removed. A division that already has work stays on record.',
            )
          }
        >
          Delete if unused
        </Button>
      </div>
    </div>
  );
}

function Gather({
  busy,
  run,
}: {
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [code, setCode] = useState('ARIGHNA');
  const [name, setName] = useState('Arighna');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post('/adopt', { code, name }),
          'Everyone and every product now sit in this one division. Therapy names are categories.',
        );
      }}
    >
      <h2 className="text-lg font-medium">Start from what you already sell</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        The names like Anti-Depressants stay on each product as a category. The field force becomes
        one division. People, doctors, chemists, and stockists are linked to it. Doing this again
        does not copy them.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field id="adopt-code" label="Code" value={code} onChange={setCode} />
        <Field id="adopt-name" label="Name" value={name} onChange={setName} />
        <Button type="submit" disabled={busy}>
          Gather into this division
        </Button>
      </div>
    </form>
  );
}

function Create({
  busy,
  run,
}: {
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post('', { code, name }),
          'The division is empty. Add people and products before anyone can work in it.',
        );
      }}
    >
      <h2 className="text-lg font-medium">Add a field force</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        The code never changes, because imports use it. The name is what people see. Sign-up stays
        closed until you decide otherwise. Nothing is copied from the first division.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field id="div-code" label="Code" value={code} onChange={setCode} />
        <Field id="div-name" label="Name" value={name} onChange={setName} />
        <Button type="submit" disabled={busy}>
          Create division
        </Button>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} required />
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
}) {
  return (
    <label className="flex min-w-48 flex-col gap-1 text-sm">
      {label}
      <select
        className="h-9 rounded-md border border-input bg-background px-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      >
        <option value="">Choose</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Place({
  people,
  divisions,
  busy,
  run,
}: {
  people: Option[];
  divisions: Option[];
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [userId, setUser] = useState('');
  const [toDivisionId, setTo] = useState('');
  const [managerId, setManager] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post('/place-person', { userId, toDivisionId, managerId }),
          'They are in that division now. Future work is stamped there.',
        );
      }}
    >
      <h2 className="text-lg font-medium">Place someone who is not in a division</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        A new field person has no book until you place them. Their manager must already be in that
        division. If they are already placed, transfer them instead.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Person" value={userId} onChange={setUser} options={people} />
        <Select label="Division" value={toDivisionId} onChange={setTo} options={divisions} />
        <Select label="Manager" value={managerId} onChange={setManager} options={people} />
        <Button type="submit" disabled={busy}>
          Place
        </Button>
      </div>
    </form>
  );
}

function Transfer({
  people,
  divisions,
  busy,
  run,
}: {
  people: Option[];
  divisions: Option[];
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [userId, setUser] = useState('');
  const [toDivisionId, setTo] = useState('');
  const [managerId, setManager] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post('/transfer-person', { userId, toDivisionId, managerId }),
          'Transferred. Work already filed stays in the old division.',
        );
      }}
    >
      <h2 className="text-lg font-medium">Transfer a person</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Finish their open DCR, expense, leave, tour plan, and stock statement first. Their doctor
        list does not follow them. The new manager must belong to the destination.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Person" value={userId} onChange={setUser} options={people} />
        <Select label="To division" value={toDivisionId} onChange={setTo} options={divisions} />
        <Select label="New manager" value={managerId} onChange={setManager} options={people} />
        <Button type="submit" disabled={busy}>
          Transfer
        </Button>
      </div>
    </form>
  );
}

function Move({
  products,
  divisions,
  busy,
  run,
}: {
  products: Option[];
  divisions: Option[];
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [productId, setProduct] = useState('');
  const [toDivisionId, setTo] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post('/move-product', { productId, toDivisionId }),
          'Future sales use the new division. Sales already filed stay put.',
        );
      }}
    >
      <h2 className="text-lg font-medium">Move a product</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        The therapy category stays. Calls and sales already saved keep the division they were filed
        under.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Product" value={productId} onChange={setProduct} options={products} />
        <Select label="To division" value={toDivisionId} onChange={setTo} options={divisions} />
        <Button type="submit" disabled={busy}>
          Move
        </Button>
      </div>
    </form>
  );
}

function Grant({
  people,
  divisions,
  busy,
  run,
}: {
  people: Option[];
  divisions: Option[];
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [userId, setUser] = useState('');
  const [divisionId, setDivision] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post(`/${divisionId}/grant`, { userId }),
          'They can enter this division. A field person still has only one.',
        );
      }}
    >
      <h2 className="text-lg font-medium">Let a director see this division</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        A director is not in a division until you add them. They then see that book, and not the
        ones you leave off.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Director" value={userId} onChange={setUser} options={people} />
        <Select label="Division" value={divisionId} onChange={setDivision} options={divisions} />
        <Button type="submit" disabled={busy}>
          Add
        </Button>
      </div>
    </form>
  );
}

function Cover({
  label,
  hint,
  options,
  divisions,
  places,
  busy,
  run,
  path,
}: {
  label: string;
  hint: string;
  options: Option[];
  divisions: Option[];
  places: Option[];
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
  path: 'doctors' | 'chemists';
}) {
  const [id, setId] = useState('');
  const [divisionId, setDivision] = useState('');
  const [territoryId, setTerritory] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post(`/${path}/${id}/cover`, { divisionId, territoryId }),
          `${label} assigned. The other division does not see this team’s calls.`,
        );
      }}
    >
      <h2 className="text-lg font-medium">Assign a {label.toLowerCase()}</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">{hint}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Select label={label} value={id} onChange={setId} options={options} />
        <Select label="Division" value={divisionId} onChange={setDivision} options={divisions} />
        <Select label="Headquarters" value={territoryId} onChange={setTerritory} options={places} />
        <Button type="submit" disabled={busy}>
          Assign
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !id || !divisionId}
          onClick={() =>
            void run(
              () => post(`/${path}/${id}/uncover`, { divisionId }),
              'Removed from this division. The record itself stays.',
            )
          }
        >
          Remove
        </Button>
      </div>
    </form>
  );
}

function Stockist({
  stockists,
  divisions,
  busy,
  run,
}: {
  stockists: Option[];
  divisions: Option[];
  busy: boolean;
  run: (fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [stockistId, setStockist] = useState('');
  const [divisionId, setDivision] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => post('/stockists/link', { stockistId, divisionId }),
          'Linked. This division can file its own statement for that stockist.',
        );
      }}
    >
      <h2 className="text-lg font-medium">Bill a stockist from this division</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        The stockist stays one firm. Each division files its own month. You cannot unlink one while
        its statement is still a draft or waiting for approval.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Stockist" value={stockistId} onChange={setStockist} options={stockists} />
        <Select label="Division" value={divisionId} onChange={setDivision} options={divisions} />
        <Button type="submit" disabled={busy}>
          Link
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !stockistId || !divisionId}
          onClick={() =>
            void run(
              () => post('/stockists/unlink', { stockistId, divisionId }),
              'Unlinked. Statements already filed stay.',
            )
          }
        >
          Unlink
        </Button>
      </div>
    </form>
  );
}
