# Вкладки над списком

Пример для React. Перед интеграцией сверь API с версией пакета в проекте. Передавай настоящие списки в панели и вычисляй счётчики из того же набора данных. SDK управляет выбранной вкладкой, клавишами и связью вкладки с панелью. [Tabs](https://ui-sdk.dev/docs/react/components/tabs)

```tsx
"use client";
import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTab, TabsPanel } from "@ui-sdk/react/tabs";

type Group = { id: string; label: string; count: number; list: ReactNode };

export function LeadGroups({ groups }: { groups: Group[] }) {
  if (!groups.length) return null;
  return (
    <Tabs defaultValue={groups[0].id}>
      <TabsList aria-label="Этап работы" className="stage-list">
        {groups.map(g => (
          <TabsTab key={g.id} value={g.id} className="stage">
            {g.label} <span>{g.count}</span>
          </TabsTab>
        ))}
      </TabsList>
      {groups.map(g => <TabsPanel key={g.id} value={g.id}>{g.list}</TabsPanel>)}
    </Tabs>
  );
}
```

```css
.stage-list { display: flex; flex-wrap: wrap; min-inline-size: 0; gap: .25rem; padding: .375rem; background: var(--surface); border-radius: 1rem; }
.stage { box-sizing: border-box; max-inline-size: 100%; min-inline-size: 0; white-space: normal; overflow-wrap: anywhere; border: 0; background: transparent; color: var(--muted); padding: .625rem .875rem; border-radius: .75rem; font: inherit; }
.stage[aria-selected="true"] { background: var(--selected); color: var(--ink); }
.stage span { font-variant-numeric: tabular-nums; }
.stage:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
```

Если группа занимает больше двух строк, переключи весь набор на UI SDK Select для одного этапа или на кнопку «Фильтры» с Drawer для нескольких условий. Оба представления читают и меняют одно состояние. На триггере виден выбранный этап либо число активных условий. Проверяй при изменении ширины контейнера, текста и счётчиков.

## Поиск и фильтры

Для поиска по списку с подсказками используй Combobox. Для текстового запроса к AI без списка вариантов собери Field, Input и Button внутри формы. Дай полю доступное имя, кнопке отправки — явное состояние загрузки. Пастельный маркер размести рядом с заголовком и исключи из дерева доступности. Для фильтра региона используй Select с выбранным значением, стрелками, вводом первых букв и закрытием по Escape. [Компоненты UI SDK](https://ui-sdk.dev/docs/react/components)

## Аналитика

Помести значение, единицу и период в одну белую панель. Для SVG area задай верхнему stop цвет основной линии с opacity .16, нижнему — тот же цвет с opacity 0. Оставь линию непрозрачной и показывай маркер на ближайшей измеренной точке. В tooltip выводи значение исходной записи. Для распределения результатов используй одну горизонтальную составную полосу и подписанную легенду.
