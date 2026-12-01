'use client';

import { useEffect, useState } from 'react';
import { api, apiReady } from '@/lib/api';
import type { TpItem } from '@/lib/tour-plans/items';

type Plan = TpItem['plan'];
type Stretch = { from: string; to: string; plan: Plan };

function planKey(plan: Plan) {
  return JSON.stringify({
    workTypeId: plan.workTypeId,
    territoryIds: [...plan.territoryIds].sort(),
    workWithUserIds: [...plan.workWithUserIds].sort(),
    routes: plan.sfcRoutes.map((route) => route.sfcRouteId).sort(),
    details: plan.details,
    sections: (plan.sections ?? []).map((section) => ({
      workTypeId: section.workTypeId,
      territoryIds: [...section.territoryIds].sort(),
      workWithUserIds: [...section.workWithUserIds].sort(),
    })),
  });
}

function stretchesOf(item: TpItem): Stretch[] {
  const days = [...(item.plan.days ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) return [{ from: item.from, to: item.to, plan: item.plan }];
  const groups: Stretch[] = [];
  for (const day of days) {
    const plan: Plan = {
      workTypeId: day.workTypeId,
      territoryIds: day.territoryIds,
      workWithUserIds: day.workWithUserIds,
      sfcRoutes: day.sfcRoutes,
      details: day.details,
      ...(day.sections?.length ? { sections: day.sections } : {}),
    };
    const last = groups[groups.length - 1];
    if (last && planKey(last.plan) === planKey(plan)) last.to = day.date;
    else groups.push({ from: day.date, to: day.date, plan });
  }
  return groups;
}

function detailText(details: unknown) {
  if (!details || typeof details !== 'object') return null;
  const row = details as Record<string, unknown>;
  const bits = [row.title, row.taskType, row.location, row.remarks, row.description].filter(
    (bit) => typeof bit === 'string' && bit.trim(),
  ) as string[];
  return bits.length ? bits.join(' · ') : null;
}

export function TourPlanReview({ item }: { item: TpItem }) {
  const [workTypes, setWorkTypes] = useState<Map<string, string>>(new Map());
  const [places, setPlaces] = useState<Map<string, string>>(new Map());
  const [people, setPeople] = useState<Map<string, string>>(new Map());
  const stretches = stretchesOf(item);
  const routes = new Map((item.routeFacts ?? []).map((route) => [route.id, route]));

  useEffect(() => {
    let live = true;
    void (async () => {
      await apiReady();
      const [options, territories, users] = await Promise.all([
        api.GET('/v1/dcrs/options', { params: { query: { date: item.from } } }),
        api.GET('/v1/dcrs/territories', {}),
        api.GET('/v1/users', { params: { query: { limit: 100 } } }),
      ]);
      if (!live) return;
      const types = new Map<string, string>();
      for (const workType of options.data?.workTypes ?? []) types.set(workType.id, workType.name);
      const placeNames = new Map<string, string>();
      for (const hq of territories.data?.items ?? []) {
        placeNames.set(hq.id, hq.name);
        for (const territory of hq.territories ?? []) placeNames.set(territory.id, territory.name);
      }
      const personNames = new Map<string, string>();
      for (const person of users.data?.items ?? []) personNames.set(person.id, person.name);
      setWorkTypes(types);
      setPlaces(placeNames);
      setPeople(personNames);
    })();
    return () => {
      live = false;
    };
  }, [item.from]);

  return (
    <div className="flex flex-col gap-3" data-testid="tp-review">
      {stretches.map((stretch) => {
        const blocks = [stretch.plan, ...(stretch.plan.sections ?? [])];
        return (
          <div key={`${stretch.from}-${stretch.to}`} className="rounded-md border p-3">
            <p className="text-sm font-medium">
              {stretch.from === stretch.to ? stretch.from : `${stretch.from} to ${stretch.to}`}
            </p>
            {blocks.map((block, index) => {
              const names = block.territoryIds.map((id) => places.get(id) ?? id);
              const withNames = block.workWithUserIds.map((id) => people.get(id) ?? id);
              const fare = block.sfcRoutes
                .map((route) => routes.get(route.sfcRouteId))
                .filter((route) => !!route)
                .map((route) => `${route.fromPlace} to ${route.toPlace}`);
              return (
                <div key={index} className="mt-2 text-sm text-muted-foreground">
                  <p className="text-foreground">
                    {workTypes.get(block.workTypeId) ?? 'Work type'}
                    {names.length ? ` · ${names.join(', ')}` : ''}
                  </p>
                  <p>{withNames.length ? `With ${withNames.join(', ')}` : 'Worked alone'}</p>
                  {fare.length ? <p>{fare.join(' · ')}</p> : null}
                  {detailText(block.details) ? <p>{detailText(block.details)}</p> : null}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
