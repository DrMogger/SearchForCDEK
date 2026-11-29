# Карточка измерения

При наведении на область графика выбери ближайшую по оси X фактическую запись. Активная точка получает сплошной маркер цвета серии и мягкий ореол. Рядом открывается карточка по [скриншоту](chart-point.png). Отключи вертикальный курсор библиотеки (в Recharts — <Tooltip cursor={false} />), убери отдельную линию активного X. Для многосерийного графика выводи значения на одну дату в общей карточке. Поставь её со смещением 12 px от маркера, у правого края перенеси влево, у нижнего подними. Для позиционирования используй popup-примитив UI SDK. Оставь карточку открытой, пока указатель над ней или над графиком. Escape закрывает её до следующего осмысленного движения или смены точки.

## Размер определяется областью данных

Начинай с подписи в одну-две строки: «Telegram · 3 заявки (25%)». Для donut и pie зарезервируй место рядом с легендой или под диаграммой и обновляй эту строку при hover, фокусе и тапе. Так круг и выбранный сектор остаются видны даже на телефоне. Бюджет, период, историю и действие «Открыть заявки» показывай в деталях по явному выбору.

Для линии и столбцов сначала примерь компактную подпись рядом с маркером. Измеряй фактическую область построения и размер подсказки после переноса текста. Если ни одна позиция не оставляет видимыми выбранную точку и ближайние значения, используй заранее выделенную строку под графиком. Для большого графика расширенную карточку разрешай только в свободной зоне: проверь пересечение с геометрией серий, маркером и легендой. При ресайзе пересчитывай размещение. Одинаковая логика для hover, focus и tap. Не уменьшай шрифт ради размещения деталей.

## Содержимое

Пример содержимого общего компонента на React. Передавай форматированные значения выбранной записи. Статус и дополнительные показатели выводи только при наличии данных. Цвет плашки выбирай по семантике статуса. Значения и единицы должны совпадать с исходной записью.

```tsx
type PointDetail = {
  title: string;
  status?: { label: string; tone: "warning" | "success" | "neutral" };
  metric: string;
  value: string;
  details: { label: string; value: string }[];
};

export function PointCard({ point, expanded = false }: { point: PointDetail; expanded?: boolean }) {
  if (!expanded) {
    return <span className="point-label">{point.title} · {point.value}</span>;
  }
  return (
    <div className="point-card">
      <header><strong>{point.title}</strong>
        {point.status && <small data-tone={point.status.tone}>{point.status.label}</small>}
      </header>
      <p><span>{point.metric}</span><b>{point.value}</b></p>
      {point.details.length > 0 && <dl>{point.details.map(item =>
        <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>
      )}</dl>}
    </div>
  );
}
```

```css
.point-label { display: inline-block; max-inline-size: 100%; overflow-wrap: anywhere; font-size: .875rem; }
.point-card { inline-size: fit-content; max-inline-size: min(16rem, 100%); box-sizing: border-box; padding: 14px; border-radius: 16px; background: var(--surface); color: var(--ink); box-shadow: 0 8px 28px rgb(32 35 34 / .12); }
.point-card header, .point-card p { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.point-card header { flex-wrap: wrap; font-size: 14px; }
.point-card small { padding: 4px 8px; border-radius: 99px; background: var(--status-bg, var(--inset)); color: var(--status-ink, var(--ink)); }
.point-card [data-tone="warning"] { background: var(--warning-bg); color: var(--warning-ink); }
.point-card [data-tone="success"] { background: var(--success-bg); color: var(--success-ink); }
.point-card p span, .point-card dt { font-size: 12px; color: var(--muted); }
.point-card b { font-size: 20px; }
.point-card dl { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; margin: 0; padding: 10px; border-radius: 10px; background: var(--inset); }
.point-card dd { margin: 2px 0 0; font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: no-preference) {
  .point-card { animation: point-enter 140ms ease-out; }
  @keyframes point-enter { from { opacity: 0; transform: translateY(3px); } }
}
```

## Движение и ввод

При первом открытии анимируй внутреннюю карточку. Внешний слой отвечает за привязку к маркеру. Держи один экземпляр открытым при смене записи: сразу обновляй текст, позицию и маркер, сохраняя карточку без повторного входа и мерцания. Для закрытия используй короткое затухание. В reduced motion сразу показывай и скрывай карточку. [AI for UI Animate](https://aiforui.dev/skills/animate)

На сенсорном экране тап открывает карточку, горизонтальное ведение пальцем непрерывно выбирает ближайшую точку. Сохрани вертикальную прокрутку страницы через touch-action: pan-y. При pointercancel прекрати отслеживание, после отпускания оставь выбранное измерение для чтения, тап снаружи закрывает его. Применяй принцип прямого управления Gestures: маркер следует текущему вводу без инерции и догоняющей пружины. [AI for UI Gestures](https://aiforui.dev/skills/gestures)

С клавиатуры Tab переводит фокус на график, стрелки выбирают предыдущую и следующую реальную запись. Свяжи активную точку с текстом карточки через aria-describedby. Проверь быстрый проход по трём точкам, обе крайние точки, тап, вертикальную прокрутку и Escape.

