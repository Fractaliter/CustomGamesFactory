-- Dwa obozy: budynki same przyzywają żołnierzy, a ci idą drogą na wrogi ratusz. Górnicy przy kopalni podnoszą dochód.
-- Ruch, walkę, przyzywanie, budowę i złoto za pokonanych liczy silnik. Tu są dochód, komputer i koniec meczu.

local INCOME, INCOME_MS = 7.5, 10000
local MINER = 3.75
-- Tyle złota zostaje komputerowi po opłaceniu górnika.
local SPARE = 80
local PRODUCERS = 3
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

-- Najpierw trzy budynki, które przyzywają, potem najtańszy, na jaki stać.
local function choose(player)
    local gold, wood = cgf.gold(player), cgf.wood(player)
    local owned = #cgf.units({player = player, building = true, main = false})
    local producer, cheapest, any
    for _, name in cgf.builds(player) do
        local kind = cgf.kind(name)
        local summons = kind.spawns and kind.spawn_ms > 0
        if gold >= kind.cost and wood >= kind.wood then
            if summons and (not producer or kind.cost < producer.cost) then producer = kind end
            if not any or kind.cost < any.cost then any = kind end
        end
        if summons and (not cheapest or kind.cost < cheapest.cost) then cheapest = kind end
    end
    local choice
    if owned == 0 or not any then choice = producer or cheapest
    elseif producer and owned < PRODUCERS then choice = producer
    else choice = any end
    if choice and gold >= choice.cost and wood >= choice.wood then return choice.id end
    return nil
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
                local kind = choose(worker.player)
                if kind then
                    local x, y = cgf.build_spot(id, kind)
                    if x then cgf.build(id, kind, x, y) end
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
