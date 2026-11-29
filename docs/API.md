# HTTP API

База локально: `http://127.0.0.1:4180`. Все данные кроме health/static требуют cookie session или `Authorization: Bearer <API_TOKEN>` из .env. Машинный токен — секрет; не передавайте его как query parameter. POST/PATCH/PUT запросам с cookie нужен `X-GP-Request: 1`; при Origin он должен совпасть с PUBLIC_ORIGIN или локальным origin.

- `POST /api/login` `{password}` → HttpOnly SameSite=Strict cookie на 12 часов. Ограничение попыток входа.
- `POST /api/logout` → удалить сессию.
- `GET /healthz` → состояние процесса.
- `GET /api/overview` → счётчики, этапы и наблюдаемая статистика по видам сигналов.
- `GET /api/companies?q=&region=&kind=&icp=` → кандидаты/компании, до 500 результатов; score, доказательства, ICP и факты. icp: match, unknown, outside, excluded.
- `GET/PATCH /api/companies/:id` → профиль/ИНН/сайт/ручные исключения. identity=verified требует известного ИНН.
- `POST /api/companies/:id/enrich` → ofdata при известном ИНН и ключе, контакты указанного HTTPS-сайта. При `DADATA_API_KEY` — до пяти кандидатов ИНН по названию; они требуют ручной проверки и не склеиваются автоматически.
- `POST /api/companies/:id/contacts` → `{name,role,channel,source_url,verified}`.
- `GET/POST /api/companies/:id/draft` → версии; POST `{channel:'email'|'call',engine:'rules'|'yandex'}` или `{channel,text}` для сохранения правки.
- `POST /api/companies/:id/deal` → `{stage,next_action,due,owner,done}`; stages qualification/contact/outreach/response/meeting/won/lost.
- `POST /api/companies/:id/bitrix` → один лид с сохранением ID. Повтор при неопределённом исходе требует сверки CRM.
- `POST /api/companies` `{name,website,region}` → добавить реальный бизнес/официальный HTTPS-сайт в очередь исследования. Первая находка домена хранится как `first_seen_at`, а не дата регистрации домена.
- `GET /api/profiles` → профили услуг и текущий выбор.
- `PUT /api/profiles` `{ "profile_id": "sdek_ecommerce" }` → выбрать `sdek_ecommerce`, `young_companies`, `manufacturers` или `early_projects`.
- `GET /api/opportunities?profile=sdek_ecommerce` → возможности по профилю: fit/timing/evidence 0–50/0–30/0–20, готовность контакта 0–100 отдельно, статус доставки, версия оценки, предложение и доказательства.
- `POST /api/companies/:id/scan` → поставить HTTPS-сайт на исследование в постоянную очередь, ответ 202.
- `POST /api/companies/:id/opportunity` → сохранить владельца, состояние, следующий шаг, срок и результат возможности.
- `GET /api/inbox` → до 200 неразобранных материалов.
- `POST /api/documents/:id/link` → `{company_id}` или `{name,region}`. Привязать к известной компании либо создать кандидата.
- `POST /api/documents/:id/reject` → убрать нерелевантный материал из очереди.
- `POST /api/documents/:id/extract` → LLM предлагает имена; требует ключ, ответ проверяет менеджер.
- `PATCH /api/signals/:id` → `{review_state:'verified'|'unreviewed'|'rejected'}`.
- `GET/POST /api/sources` → список / новая публичная RSS-лента `{name,url}`.
- `PATCH /api/sources/:id` → `{enabled,interval_minutes,config?}`. Интервал 15–10080 минут. HH config: terms/areas/pages. ofdata config: okved/region_codes/lookback_days/max_requests. При изменении config передавать также текущее enabled.
- `POST /api/sources/:id/run` → асинхронный запуск, 202. Результат смотреть в runs; 202 не означает успешный сбор.
- `GET /api/runs` → последние 100 запусков.
- `GET/PUT /api/automation` → `{enabled,min_score,due_days,owner}`; PUT применяет правило и создаёт недостающие задачи квалификации.
- `GET/PUT /api/profile` → `{regions:[],okved:[],fresh_days:90}`.
- `GET /api/integrations` → какие env заданы и что требуется; ключи не возвращаются.

Скан сайта соблюдает `robots.txt`, до 5 страниц и паузу 2 секунды между запросами. Статусы доставки: `cdek_confirmed`, `competitor_only`, `no_delivery_found`, `unknown`; неизвестный результат не доказывает отсутствие перевозчика. Наблюдение хранит URL и цитату.
- `POST /api/ingest` → одна запись или `{items:[...]}`, максимум 100, тело до 1 МБ. Идемпотентность по внешнему ID и источнику manual.
- `GET /api/export` → JSON фактов, компаний, контактов, задач, черновиков и профиля; не включает секреты/сессии. Snapshot всей SQLite: `npm run backup`.

Пример нормализованной записи для webhook/импорта (синтетический формат, не seed рабочей базы):

```json
{
  "external_id": "provider-event-123",
  "url": "https://company.example/news/start",
  "title": "Предприятие сообщило о запуске линии",
  "excerpt": "Короткий фрагмент доказательства без полного текста статьи",
  "published_at": "2026-11-27T09:00:00Z",
  "kind": "launch",
  "company": {"name": "Название из источника", "inn": "1234567890", "region": "Татарстан", "okved": "22.29"}
}
```

Типы: launch, expansion, construction, registration, registry_change, hiring, tender, negative. Импортированная организация не считается автоматически подтверждённой по одному введённому ИНН. Не передавайте вымышленные объёмы как факты.

## CRM

Внутренняя воронка сделок. Все запросы требуют авторизации; данные хранятся отдельно от `deals`, `opportunities` и задач менеджера.

- `GET /api/crm` → доска: этапы, сделки с названием компании, контактом сделки, приоритетом возможности и признаком просрочки; список ответственных, профили услуги и сводка (открытые, просрочены, выиграно, отказы, сумма открытых сделок).
- `GET /api/crm/companies?q=` → до 20 компаний для выбора по названию, ИНН или региону, с числом открытых сделок.
- `POST /api/crm/deals` `{company_id, title?, stage?, owner?, amount?, next_action?, due?, profile_id?, contact_id?}` → сделка. Новая сделка начинается с открытого этапа; `due` — дата `ГГГГ-ММ-ДД`.
- `GET/PATCH/DELETE /api/crm/deals/:id` → карточка с историей и контактами компании. PATCH принимает `title, stage, owner, amount, next_action, due, lost_reason, contact_id`; переход на «Сделку» помечает компанию клиентом, «Сделка» и «Отказ» записывают исход в `demand_feedback`.
- `POST /api/crm/deals/:id/activities` `{kind, text, occurred_at?}` → запись истории. `kind`: call, email, meeting, message, note, other; дата не позже сегодня.
- `POST /api/crm/companies/:id/contacts` `{name, role?, email?, phone?, note?}`, `PATCH/DELETE /api/crm/contacts/:id` → рабочие контакты компании; контакт принадлежит одной компании.
- `GET /api/crm/export` → сделки, контакты и история без секретов и сессий.
