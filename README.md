# Sellgar Payment Service

Пограничная интеграция с платёжным провайдером: операции оплаты, результаты,
уведомления, сверка неизвестного результата и полные/частичные возвраты.

Состав и цена соглашения принадлежат Order. Резерв/остаток — Store.
Сервис не реализует собственный платёжный процессинг.

Рабочая ветка — `development`, выпуск — `master`. Реализована тестовая интеграция
провайдера. Реальные банковские операции, чеки, возвраты и email пока не подключены.

Правила: [AGENTS.md](AGENTS.md).

Из `code/`: `yarn install --immutable`, `yarn build`, `yarn test --runInBand`,
`yarn test:integration`. Тесты используют случайные PostgreSQL-схемы;
credentials — из environment либо `PAYMENT_TEST_ENV_FILE`.
Запуск по `.env.example` требует явного `PAYMENT_PROVIDER=test`, собственной базы
и `yarn migration:run`. Публичного HTTP API оплаты нет.

Внутренние команды: `payment.start`, `payment.get`, `payment.test.result`.
Start получает стабильные `commandId`, `paymentUuid`, `orderUuid`, decimal `amount`,
`currencyCode`, `email` от доверенного Order. Сохраняет намерение до вызова адаптера,
возвращает `processing`, `provider=test` и стабильную тестовую ссылку операции.
Get: `{paymentUuid, orderUuid}`. Тестовый результат: те же UUID, новый `commandId`,
`outcome=succeeded|failed`. Он не является банковским подтверждением.
Терминальный результат не обращается назад; повтор не дублирует outbox.

События `payment.succeeded` / `payment.failed` содержат согласованную сумму и версию
операции. Order проверяет их перед изменением состояния.

Проверено: build, 13 unit-тестов, 5 PostgreSQL-тестов, сквозной RMQ smoke с Order.
Код интеграции локальный, в dev не раскатывался.

## Доставка

Подготовлены Docker targets `tests/application/migration`, Helm values и workflows
общего `delivery-v0.7.0`, с обязательной unit job до сборки. Dev использует только
`PAYMENT_PROVIDER=test`; prod не настроен. Публикации и первого rollout ещё не было.
Порядок подготовки и проверки: [docs/deployment.md](docs/deployment.md).
