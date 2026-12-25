-- RTS: robotnicy zbierają złoto i drewno, budynki szkolą wojsko, wygrywa ten, komu zostanie ratusz.
-- Ruch, walkę, zbieranie, budowę i szkolenie liczy silnik. Tu są komputer i koniec meczu.

local WORKERS, ARMY = 8, 10
local BUILDINGS = 3
-- Od tylu żołnierzy komputer rusza na wroga.
local ATTACK_FROM = 4
local STEP = 100

local over = {}

local function trains(name) return #cgf.trains(name) > 0 end

local function count_workers(player) return #cgf.units({player = player, worker = true}) end
local function count_army(player) return #cgf.units({player = player, mobile = true, worker = false}) end

local function send_workers()
    for _, id in cgf.units({bots = true, worker = true}) do
        local worker = cgf.unit(id)
        local busy = false
        if worker.job then
            busy = worker.moving or worker.at_site
            -- Budowniczy bez drogi do budowy wraca do pracy.
            if not busy then
                cgf.leave_site(id)
                worker = cgf.unit(id)
            end
        end
        if not busy and not worker.gathering and not cgf.gather(id, "gold") then cgf.gather(id, "wood") end
    end
end

local function train_units()
    for _, id in cgf.units({bots = true, building = true, ready = true}) do
        local building = cgf.unit(id)
        if building.queue == 0 then
            for _, name in cgf.trains(building.type) do
                if cgf.can_train(id, name) then
                    local worker = cgf.kind(name).role == "worker"
                    local full = if worker then count_workers(building.player) >= WORKERS else count_army(building.player) >= ARMY
                    if not full then
                        cgf.train(id, name)
                        break
                    end
                end
            end
        end
    end
end

-- Co gracz ma i co już zaplanował.
local function look(player)
    local all, producers, others, site = 0, 0, 0, nil
    for _, id in cgf.units({player = player}) do
        local unit = cgf.unit(id)
        local name = unit.plan
        if unit.building then
            name = if unit.main then nil else unit.type
            if not unit.ready and not unit.built_by then site = site or id end
        end
        if name then
            all += 1
            if trains(name) then producers += 1 else others += 1 end
        end
    end
    return {all = all, soldiers = producers == 0 or others > 0, site = site}
end

-- Najpierw koszary, potem dom z zaopatrzeniem, potem drugie koszary.
local function choose(player, soldiers)
    local gold, wood = cgf.gold(player), cgf.wood(player)
    local best
    for _, name in cgf.builds(player) do
        local kind = cgf.kind(name)
        if not kind.main and trains(name) == soldiers and gold >= kind.cost and wood >= kind.wood and (not best or kind.cost < best.cost) then best = kind end
    end
    return best and best.id
end

local function build()
    local seen = {}
    for _, id in cgf.units({bots = true, builder = true}) do
        local worker = cgf.unit(id)
        if not worker.job and not worker.plan then
            local player = worker.player
            local home = seen[player] or look(player)
            seen[player] = home
            if home.site then
                cgf.resume(id, home.site)
                seen[player] = nil
            elseif home.all < BUILDINGS then
                local kind = choose(player, home.soldiers)
                if kind then
                    local x, y = cgf.build_spot(id, kind)
                    if x and cgf.build(id, kind, x, y) then seen[player] = nil end
                end
            end
        end
    end
end

-- Najbliższy ratusz drugiej drużyny.
local function foe_hall(player)
    local sx, sy = cgf.start(player)
    local best, near
    for _, id in cgf.units({team = 3 - cgf.team(player), main = true}) do
        local hall = cgf.unit(id)
        local far = math.abs(hall.x - sx) + math.abs(hall.y - sy)
        if not best or far < near then best, near = id, far end
    end
    return best
end

local function attack(now)
    for player = 1, cgf.players() do
        -- Szukanie drogi przez mapę trwa długo, więc raz na sekundę, a każdy komputer w innym kroku.
        if (now // STEP + 1 + (player - 1) * 3) % 10 == 0 and not cgf.human(player) and count_army(player) >= ATTACK_FROM then
            local hall = foe_hall(player)
            if hall then
                for _, id in cgf.units({player = player, mobile = true, worker = false}) do
                    local soldier = cgf.unit(id)
                    -- Żołnierz w walce najpierw ją kończy.
                    if not soldier.ordered and not soldier.target then cgf.attack(id, hall) end
                end
            end
        end
    end
end

local function lead_computers(now)
    send_workers()
    train_units()
    build()
    attack(now)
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

lead_computers(0)

cgf.every(STEP, function()
    judge()
    lead_computers(cgf.now())
end)
