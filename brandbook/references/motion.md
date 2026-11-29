# Движение

Выбирай источник для каждого взаимодействия из [каталога AI for UI](https://aiforui.dev/skills). Для нажатий и появления поверхностей см. [Animate](https://aiforui.dev/skills/animate), для drag и swipe — [Gestures с интерактивным сравнением](https://aiforui.dev/skills/gestures). Приведённые числа — настройки брендбука.

## Нажатие

Пример для основной кнопки. Сохрани размеры области нажатия и доступный focus-visible. Движение применяй к внутренней обёртке.

```css
.action > .face { display: inline-flex; }
@media (prefers-reduced-motion: no-preference) {
  .action > .face { transition: transform 120ms ease-out; }
  .action:enabled:active > .face { transform: scale(.97); }
}
```

## Мобильная панель фильтров

Собери Drawer, DrawerTrigger, DrawerBackdrop, DrawerContent с заголовком и DrawerClose. Сохрани встроенное управление фокусом и жестами. Прежде чем менять физику, проверь стандартный drag на устройстве. [Drawer UI SDK](https://ui-sdk.dev/docs/react/components/drawer)

Эталон Gestures: ручка движется вместе с пальцем, у края появляется сопротивление. Затемнение уменьшается с прогрессом жеста. Медленный короткий жест возвращает панель, длинный или быстрый взмах вниз закрывает её. При отпускании движение продолжается из текущей позиции с текущей скоростью. Проверяй прокрутку содержимого отдельно от жеста за ручку.

Пример расчёта для собственного behavior, если в проекте нужен особый порог. offsetY и velocityY направлены вниз, единицы — px и px/s. Передавай результат в состояние Drawer один раз при отпускании.

```ts
function sheetRelease(offsetY: number, height: number, velocityY: number) {
  const progress = Math.min(1, Math.max(0, offsetY / Math.max(1, height)));
  return {
    backdropOpacity: 0.24 * (1 - progress),
    dismiss: velocityY >= 650 || (progress >= 0.4 && velocityY >= 0),
  };
}
```

Оставь кнопку закрытия и Escape. Для reduced motion сохрани прямое управление пальцем и мгновенно заверши отпускание без инерционного пролёта. При повторном открытии фокус и положение панели должны восстановиться.
