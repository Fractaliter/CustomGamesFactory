-- Dwa obozy: budynki same przyzywają żołnierzy, a ci idą drogą na wrogi ratusz. Górnicy przy kopalni podnoszą dochód.
-- Budynki można ulepszać dwa razy: przyzywają wtedy silniejszych żołnierzy i dają większy dochód.
-- Ruch, walkę, przyzywanie, budowę, ulepszenia i złoto za pokonanych liczy silnik. Tu są dochód, komputer i koniec meczu.

local INCOME, INCOME_MS = 7.5, 10000
local MINER = 3.75
-- Tyle złota zostaje komputerowi po opłaceniu górnika.
local SPARE = 80
-- Tyle budynków stawia komputer przed pierwszym ulepszeniem. Co tyle budynków stawia wieżę.
local START, TOWER_EVERY = 3, 5
-- Więcej budynków komputer nie stawia, potem już tylko ulepsza. Bez tego dwa równe komputery zapełniłyby mapę żołnierzami.
local MOST = 12
local STEP = 100

local purse = {}
local over = {}
for player = 1, cgf.players() do purse[player] = 0 end

-- Podstawa, budynki i górnicy przy kopalniach.
local function income_of(player)
    local gold = INCOME
    for _, id in cgf.units({player = player, building = true, ready = true}) do
        local kind = cgf.kind(cgf.unit(id).type)
        if kind.role ~= "tower" then gold += kind.income end
    end
    for _, id in cgf.units({player = player, mobile = true}) do
        if cgf.mining(id) then gold += MINER end
    end
    return gold
end

local function pay()
    for player = 1, cgf.players() do
        purse[player] += income_of(player)
        local whole = purse[player] // 1
        purse[player] -= whole
        if whole > 0 then cgf.add_gold(player, whole) end
    end
end

local function show_income()
    for player = 1, cgf.players() do
        if cgf.plays(player) then cgf.income(player, income_of(player)) end
    end
end

-- Komputer: na początku kilka budynków, potem na zmianę ulepszenie i nowy budynek, a co kilka budynków wieża.
-- Raz wybrany cel zostaje, dopóki nie uzbiera na niego złota, więc nie wydaje wszystkiego na najtańsze rzeczy.
local aims = {}

local function levels(player)
    local count = 0
    for _, id in cgf.units({player = player, building = true, main = false}) do
        local kind = cgf.unit(id).type
        if string.sub(kind, -2) == "-2" then count += 1 elseif string.sub(kind, -2) == "-3" then count += 2 end
    end
    return count
end

local function producers(player)
    local list = {}
    for _, name in cgf.builds(player) do
        local kind = cgf.kind(name)
        if kind.spawns and kind.spawn_ms > 0 then table.insert(list, kind) end
    end
    table.sort(list, function(a, b) return a.cost < b.cost end)
    return list
end

local function tower(player)
    for _, name in cgf.builds(player) do
        if cgf.kind(name).role == "tower" then return name end
    end
    return nil
end

-- Najtańsze ulepszenie, jakie jest: budynek i to, czym się stanie.
local function next_upgrade(player)
    local where, what, price
    for _, id in cgf.units({player = player, building = true, main = false, ready = true}) do
        for _, name in cgf.upgrades(id) do
            local cost = cgf.kind(name).cost
            if not price or cost < price then where, what, price = id, name, cost end
        end
    end
    return where, what
end

local function aim(player)
    local owned = #cgf.units({player = player, building = true, main = false})
    local done = levels(player)
    if owned >= START and (done < owned - 1 or owned >= MOST) and next_upgrade(player) then return "upgrade" end
    if owned >= MOST then return nil end
    if owned % TOWER_EVERY == TOWER_EVERY - 1 and tower(player) then return tower(player) end
    local list = producers(player)
    if #list == 0 then return tower(player) end
    -- Pierwszy jest najtańszy, dalej po kolei, drugi gracz drużyny od innego miejsca.
    if owned == 0 then return list[1].id end
    return list[(owned + (player - 1) // 2) % #list + 1].id
end

local function waiting_site(player)
    for _, id in cgf.units({player = player, ready = false}) do
        if not cgf.unit(id).built_by then return id end
    end
    return nil
end

local function lead_computers()
    for _, id in cgf.units({bots = true, main = true}) do
        if cgf.gold(cgf.unit(id).player) >= cgf.recruit_cost() + SPARE and cgf.free_mine(id) then cgf.recruit(id) end
    end
    for _, id in cgf.units({bots = true, builder = true}) do
        local worker = cgf.unit(id)
        if not worker.job and not worker.plan then
            local site = waiting_site(worker.player)
            if site then
                cgf.resume(id, site)
            else
                local player = worker.player
                aims[player] = aims[player] or aim(player)
                if aims[player] == "upgrade" then
                    local where, what = next_upgrade(player)
                    if not where or cgf.upgrade(where, what) then aims[player] = nil end
                elseif aims[player] and cgf.gold(player) >= cgf.kind(aims[player]).cost then
                    local x, y = cgf.build_spot(id, aims[player])
                    if x then cgf.build(id, aims[player], x, y) end
                    -- Gdy zabrakło miejsca, komputer ulepsza.
                    aims[player] = if x then nil else "upgrade"
                end
            end
        end
    end
end

-- Drużyna gra, dopóki stoi choć jeden jej ratusz.
local function judge()
    for team = 1, 2 do
        if not over[team] then
            if #cgf.units({team = team, main = true}) == 0 then
                over[team] = true
                cgf.lose(team)
            elseif #cgf.units({team = 3 - team, main = true}) == 0 then
                over[team] = true
                cgf.win(team)
            end
        end
    end
end

show_income()
lead_computers()

cgf.every(STEP, function()
    local now = cgf.now()
    judge()
    if (now + STEP) % INCOME_MS == 0 then pay() end
    if now % 1000 == 0 then show_income() end
    lead_computers()
end)
