export type RouteFare = {
  id: string;
  bothWayAmount: number | null;
  da: number | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function dayTaDa(sections: RouteFare[][]) {
  const once = new Map<string, RouteFare>();
  for (const section of sections) {
    for (const route of section) if (!once.has(route.id)) once.set(route.id, route);
  }
  const routes = [...once.values()];
  const ta = r2(routes.reduce((sum, r) => sum + (r.bothWayAmount ?? 0), 0));
  const das = routes.map((r) => r.da).filter((n): n is number => n != null);
  return { ta, da: das.length ? r2(Math.max(...das)) : 0 };
}
