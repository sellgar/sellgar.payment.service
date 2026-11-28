# Подготовка Payment к доставке

Task contract, 2026-11-28: подготовить тестовую интеграцию к общей Helm CI-доставке
по образцу Cart. Публикация, настройка GitHub доступов и rollout не входят в этап.

Корневой Dockerfile содержит `tests`, `application`, `migration`: закреплённый
Node 24, Yarn immutable, отдельные production-зависимости и собранный outbox.
Application запускается от UID 1000 и не содержит миграции/их CLI entrypoint.
Migration image применяет явные TypeORM-миграции до приложения.

Workflows development/checks/production используют `delivery-v0.7.0`:
unit → build → publish → migrate → deploy. Неуспешные unit блокируют сборку;
PR не запускает доставку. Production — ручное продвижение проверенного digest
из master, без пересборки. Компонентная CI job не добавляется.

## Runtime

- База/роль `payment_srv`, credentials только из Secret `payment-database`.
- RabbitMQ Secret `rabbitmq-default-user`, очередь `payment_srv.command.queue`,
  exchange `event.exchange`; GHCR pull через существующий `ghcr-pull`.
- `/app/.env` из ConfigMap, HTTP/Service 8080, `/health` проверяет БД и RMQ.
  Одна реплика, non-root/read-only, без Kubernetes API token и Ingress.
- Явный `PAYMENT_PROVIDER=test` только в dev. Банк не вызывается; тестовая оплата
  автоматически подтверждается через 10 секунд. Worker проверяет сохранённые
  операции раз в секунду и продолжает после рестарта. `payment.test.result` остаётся внутренней
  командой, публичный webhook/HTTP endpoint для неё не добавляется.
- Production values не заполнены, тестовый провайдер туда не переносится.
  Готовность тестового адаптера не означает готовность банковской интеграции.

ConfigMap, Helm values и workflow принадлежат этому репозиторию. Infrastructure
владеет БД/ролями и генерацией Secrets, общий runner обслуживает все приложения.
Новых runner и Argo Application не создаётся. Перед публикацией подготовить
платформу, доступ общего runner, checkout submodules/GHCR по
`docs/checkout-services.md` инфраструктурного репозитория.

## Локальная проверка

Из корня репозитория:

```bash
docker build --platform linux/amd64 --target tests .
docker build --platform linux/amd64 --target application -t sellgar-payment-deploy:application .
docker build --platform linux/amd64 --target migration -t sellgar-payment-deploy:migration .
```

Из корня workspace: `node agent/scripts/smoke-checkout-images.cjs` проверяет
миграцию и повтор, запуск настоящего production image без dev-зависимостей
и readiness при отключении брокера. Временная Docker-сеть, без host ports
и рабочих volumes, с очисткой ресурсов. Полный путь событий с Order проверяет
`agent/scripts/smoke-order-checkout.cjs`.

Проверено 2026-11-28: Docker tests (13 unit), application/migration images,
actionlint и Helm strict lint/render успешны. Image smoke проверил миграцию
дважды от non-superuser, production dependencies, запуск non-root/read-only,
health 200 и 503 при потере брокера. Незаполненный prod блокируется schema
validation. Это результат локальной проверки, dev rollout не выполнялся.
