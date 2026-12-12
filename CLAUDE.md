# Cellar Agent: team rules (read before every task)
## Team
Make sure it uses whop
Two engineers, each running their own Claude Code, in parallel on one repo.
- ENG1 (AJ): data, String scraping, forecast, order/cash logic. Branch prefix eng1/
- ENG2 (teammate): UI/agent feed, Netlify deploy, Whop, chat. Branch prefix eng2/
Never do the other engineer's work.
## File ownership (only edit files you own)
- ENG1: /shared/**, /data/**, /scripts/**, /netlify/functions/forecast*, suggest-order*, cash*, string-*
- ENG2: /src/**, /netlify/functions/chat*, whop-*, agent-*, netlify.toml, /public/**
- SHARED (small additive edits only): package.json, README.md, .env.example
- Need a change in a file you don't own? Write it under "Requests for other engineer" in your PR description.
## Contract
/shared/schema.js is the source of truth (ENG1 owns; only add fields, never rename/remove):
SaleRow{date,sku,name,category(wine_red|wine_white|rose|sparkling|spirits|aperitif|beer|other),qty,unit_price,channel(walkin|online|private)} · Product{sku,name,category,case_size,cost,price,stock} · SupplierPrice{sku,supplier,price_per_btl,case_size,min_order_usd,cutoff_time,delivery_days,source_url,scraped_at} · TrendSignal{category,sku?,score(-1..1),reason,source_url,scraped_at} · ForecastDay{date,revenue,walkin,online,weather{precip_prob,temp},why} · OrderLine{sku,name,supplier,cases,case_size,unit_price,total,reason} · Invoice{id,supplier,amount,delivered_on,due_on(=delivered+30d),status(scheduled|approved|paid|failed)} · AgentCard{id,type(order|cash_warning|payment|trend|info),title,body,amount?,actions[approve|edit|skip],payload,created_at,status}
Endpoints (ENG1 builds, ENG2 consumes): GET /.netlify/functions/forecast, POST /suggest-order, GET /cash, GET /string-progress. Until they exist, the UI reads /data/*.json mocks.
## Git
- NEVER commit/push to main. One feature = one branch = one small PR into main.
- Before starting AND before each PR: `git fetch origin && git rebase origin/main`, then `npm install && npm run build`; fix errors.
- package.json: add deps one at a time, no reformatting; on conflict keep both sides' deps.
- No secrets in git; .env is gitignored; list names in .env.example.
- PR description: what, how to test, files touched, requests for other engineer. Push often.
## Product
Owner only APPROVES; UI is an agent feed, not a dashboard. Label sample data "Sample data". Everything must run in demo mode with zero API keys. Payments are mocked; say so in UI.
