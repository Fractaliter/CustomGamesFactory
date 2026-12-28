-- Tower Defense: fale idą na portal obu drużyn, budowniczy stawia wieże jak labirynt i ulepsza je.
-- Ruch, wieże, budowę, ulepszenia i złoto za pokonanych liczy silnik. Tu są fale, życia, dochód, komputer i koniec meczu.

local FIRST_MS, WAVE_MS, GAP_MS = 12000, 22000, 700
local LIVES, LEAK = 20, 1
local INCOME, INCOME_MS = 7.5, 10000
-- Nagroda dla każdego gracza za wytrzymaną falę, żeby było za co ulepszać wieże.
local PRIZE, PRIZE_GROW = 15, 5
local STEP = 100

-- hp to procent życia z katalogu. Tyle jednostek przypada na jednego obrońcę.
local WAVES = {
    {hp = 100, units = {{"pelzacz", 6}}},
    {hp = 115, units = {{"pelzacz", 8}}},
    {hp = 130, units = {{"pelzacz", 8}, {"biegacz", 4}}},
    {hp = 145, units = {{"biegacz", 8}, {"pelzacz", 6}}},
    {hp = 160, units = {{"pancerny", 4}, {"pelzacz", 6}}},
    {hp = 180, units = {{"biegacz", 8}, {"pancerny", 4}}},
    {hp = 200, units = {{"herszt", 1}, {"pancerny", 6}}},
    {hp = 220, units = {{"biegacz", 10}, {"pelzacz", 8}}},
    {hp = 245, units = {{"pancerny", 6}, {"biegacz", 8}}},
    {hp = 280, units = {{"herszt", 2}, {"pancerny", 8}}},
    {hp = 310, units = {{"biegacz", 12}, {"pancerny", 6}}},
    {hp = 350, units = {{"pancerny", 10}, {"pelzacz", 8}}},
    {hp = 390, units = {{"biegacz", 16}, {"herszt", 1}}},
    {hp = 440, units = {{"pancerny", 12}, {"herszt", 1}}},
    {hp = 500, units = {{"herszt", 3}, {"pancerny", 8}}},
}

local lives = {LIVES, LIVES}
local wave, next_at, gap = 0, FIRST_MS, 0
local coming = false
local queue = {}
local purse = {}
local over = {}

-- Pierwszy gracz każdej drużyny. Jego są potwory, które idą na drugą drużynę.
local first = {}
for player = 1, cgf.players() do
    purse[player] = 0
    first[cgf.team(player)] = first[cgf.team(player)] or player
    cgf.income(player, INCOME)
end

local function size(team)
    local count = 0
    for player = 1, cgf.players() do
        if cgf.team(player) == team and cgf.plays(player) then count += 1 end
    end
    return count
end

local function show()
    local after = WAVES[wave + 1]
    cgf.wave(wave, #WAVES, {next = if coming or not after then nil else next_at, coming = coming, hp = after and after.hp, units = after and after.units})
end

-- Każdy obrońca przyprowadza swoją falę, więc mniejsza drużyna dostaje mniej potworów.
local function call_wave()
    if wave > 0 then
        for player = 1, cgf.players() do
            if cgf.plays(player) and lives[cgf.team(player)] > 0 then cgf.add_gold(player, PRIZE + PRIZE_GROW * wave) end
        end
    end
    wave += 1
    coming = true
    gap = GAP_MS
    local sent = {0, 0}
    for player = 1, cgf.players() do
        if cgf.plays(player) then
            local team = cgf.team(player)
            for _, group in WAVES[wave].units do
                for _ = 1, group[2] do
                    sent[team] += 1
                    local x, y = cgf.gate(team, sent[team])
                    table.insert(queue, {kind = group[1], from = 3 - team, x = x, y = y})
                end
            end
        end
    end
    show()
end

local function step_waves(now)
    if not coming then
        if wave >= #WAVES or now < next_at then return end
        call_wave()
        -- Pierwsza fala rusza od razu, następne krok później.
        if wave > 1 then return end
    end
    gap += STEP
    while #queue > 0 and gap >= GAP_MS do
        gap -= GAP_MS
        for _ = 1, size(queue[1].from) do
            local mob = table.remove(queue, 1)
            if not mob then break end
            cgf.spawn(mob.kind, {player = first[mob.from], x = mob.x, y = mob.y, hp = WAVES[wave].hp, wave = true})
        end
    end
    if #queue == 0 then
        coming = false
        next_at = now + WAVE_MS
        show()
    end
end

local function pay()
    for player = 1, cgf.players() do
        purse[player] += INCOME
        local whole = purse[player] // 1
        purse[player] -= whole
        if whole > 0 then cgf.add_gold(player, whole) end
    end
end

-- Komputer kupuje wieżę, która daje najwięcej obrażeń za złoto, i stawia ją tam, gdzie fala idzie w jej zasięgu najdłużej.
local function best_tower(player)
    local best, value
    local gold = cgf.gold(player)
    for _, name in cgf.builds(player) do
        local kind = cgf.kind(name)
        if kind.damage > 0 and kind.attack_ms > 0 and kind.cost <= gold then
            local worth = kind.damage / kind.attack_ms * kind.range / math.max(1, kind.cost)
            if not best or worth > value then best, value = name, worth end
        end
    end
    return best
end

-- Ulepszenie, które daje najwięcej obrażeń za złoto: wieża, czym się stanie i ile jest warte.
local function best_upgrade(player)
    local where, what, value
    for _, id in cgf.units({player = player, building = true, main = false, ready = true}) do
        local now = cgf.kind(cgf.unit(id).type)
        for _, name in cgf.upgrades(id) do
            local kind = cgf.kind(name)
            local worth = (kind.damage / kind.attack_ms * kind.range - now.damage / now.attack_ms * now.range) / math.max(1, kind.cost)
            if not value or worth > value then where, what, value = id, name, worth end
        end
    end
    return where, what
end

-- Tyle wież stawia komputer przed pierwszym ulepszeniem, a potem ulepsza raz na każdą nową wieżę.
local START = 8
local steps = {}

local function lead_computers(now)
    for _, id in cgf.units({bots = true, builder = true}) do
        local worker = cgf.unit(id)
        if not worker.job and not worker.plan then
            local site
            for _, one in cgf.units({player = worker.player, ready = false}) do
                if not cgf.unit(one).built_by then site = one break end
            end
            if site then
                cgf.resume(id, site)
            -- Szukanie miejsca trwa długo, więc raz na sekundę, a każdy komputer w innym kroku.
            elseif (now // STEP + 1 + (worker.player - 1) * 3) % 10 == 0 then
                local player = worker.player
                steps[player] = steps[player] or 0
                local owned = #cgf.units({player = player, building = true, main = false})
                local where, what
                if owned >= START and steps[player] <= owned - START then where, what = best_upgrade(player) end
                local tower = not where and best_tower(player)
                -- Na wybrane ulepszenie komputer oszczędza.
                if where then
                    if cgf.upgrade(where, what) then steps[player] += 1 end
                elseif tower then
                    for _, spot in cgf.tower_spots(id, tower, 40) do
                        if cgf.build(id, tower, spot.x, spot.y) then break end
                    end
                end
            end
        end
    end
end

local function judge()
    for team = 1, 2 do
        if not over[team] and first[team] then
            if lives[team] <= 0 or #cgf.units({team = team, main = true}) == 0 then
                over[team] = true
                cgf.lose(team)
            elseif wave >= #WAVES and not coming and #cgf.units({team = 3 - team, wave = true}) == 0 then
                over[team] = true
                cgf.win(team)
            end
        end
    end
end

cgf.on("leak", function(_, _, team, portal)
    lives[team] = math.max(0, lives[team] - LEAK)
    cgf.lives(team, lives[team])
    if lives[team] == 0 then cgf.kill(portal) end
end)

cgf.lives(1, LIVES, LIVES)
cgf.lives(2, LIVES, LIVES)
show()
lead_computers(0)

cgf.every(STEP, function()
    local now = cgf.now()
    step_waves(now)
    judge()
    if (now + STEP) % INCOME_MS == 0 then pay() end
    lead_computers(now)
end)
