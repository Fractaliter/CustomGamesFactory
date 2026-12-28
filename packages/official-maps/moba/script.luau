-- MOBA na dwóch liniach z dżunglą. Wygrywa drużyna, która zburzy nexus przeciwnika.
-- Bohaterów, sklep, wieże i złoto za pokonanych liczy silnik. Tu są fale stworów, obozy w dżungli i wódz.

local FIRST_MS, WAVE_MS, GAP_MS = 10000, 30000, 700
local GROW, GROW_EVERY = 12, 3 -- co trzy fale stwory są mocniejsze o 12 procent
local NAMES = {"Anioły", "Demony"}
local MINIONS = {
    {melee = "aniol-straznik", ranged = "aniol-lucznik"},
    {melee = "demon-sluga", ranged = "demon-zaklinacz"},
}
local WAVE = {"melee", "melee", "melee", "ranged", "ranged", "ranged"}

-- Dżungla
local CAMP_FIRST_MS, CAMP_BACK_MS = 30000, 75000
local CAMP_GROW = 8 -- procent siły obozów na każdą minutę
local SMALL = {{"lesny-pelzacz", 0, -1.2}, {"lesny-pelzacz", 0, 1.2}, {"lesny-biegacz", 1.2, 0}}
local BIG = {{"lesny-pancerny", 0, -0.9}, {"lesna-bestia", 0, 0.9}}

-- Wódz
local BOSS_FIRST_MS, BOSS_BACK_MS = 240000, 240000
local BOSS_GOLD, BOSS_POWER, BOSS_POWER_MS = 150, 30, 90000
local CALM_RANGE = 10 -- gdy w pobliżu nie ma bohatera, potwory się leczą

local wave, next_at, spawn_at = 0, FIRST_MS, 0
local queue = {}
local buff_until = {0, 0}
local broken = {0, 0} -- ile wież rywala zburzyła drużyna
local TOWER_POWER = 8 -- o tyle procent silniejsze stwory za każdą zburzoną wieżę
local LATE_WAVE = 30 -- od tej fali stwory rosną coraz szybciej
local boss, boss_at = nil, BOSS_FIRST_MS
local camps = {}
for i = 1, 8 do
    local x, y = cgf.point("oboz-" .. i)
    camps[i] = {x = x, y = y, side = if i % 2 == 1 then 1 else -1, list = if i <= 4 then SMALL else BIG, ids = {}, back_at = CAMP_FIRST_MS}
end

local function growth()
    return 100 + CAMP_GROW * (cgf.now() // 60000)
end

cgf.on("start", function()
    cgf.wave(0)
    cgf.goal("Zburz nexus przeciwnika")
    for player = 1, cgf.players() do
        cgf.message("Grasz po stronie: " .. NAMES[cgf.team(player)] .. ". Zburz nexus przeciwnika.", player)
    end
end)

-- Fale na obu liniach
cgf.every(100, function()
    local now = cgf.now()
    if now >= next_at then
        next_at += WAVE_MS
        spawn_at = now
        wave += 1
        cgf.wave(wave)
        for _, role in WAVE do table.insert(queue, role) end
    end
    if #queue == 0 or now < spawn_at then return end
    spawn_at = now + GAP_MS
    local role = table.remove(queue, 1)
    local late = math.max(0, wave - LATE_WAVE)
    local base = 100 + GROW * ((wave - 1) // GROW_EVERY) + late * late
    for road = 1, cgf.roads() do
        for team = 1, 2 do
            local power = base + TOWER_POWER * broken[team] + (if now < buff_until[team] then BOSS_POWER else 0)
            cgf.spawn(MINIONS[team][role], {team = team, road = road, back = team == 2, hp = power, damage = power})
        end
    end
end)

local function calm(x, y)
    for player = 1, cgf.players() do
        local hero = cgf.plays(player) and cgf.unit(cgf.hero(player))
        if hero and hero.alive then
            local dx, dy = hero.x - x, hero.y - y
            if dx * dx + dy * dy < CALM_RANGE * CALM_RANGE then return false end
        end
    end
    return true
end

local function rest(id)
    local unit = cgf.unit(id)
    if unit and unit.alive and unit.hp < unit.max_hp then
        cgf.heal(id, unit.max_hp // 10)
    end
end

local function clock(ms)
    local seconds = math.max(0, ms // 1000)
    local rest_seconds = seconds % 60
    return (seconds // 60) .. ":" .. (if rest_seconds < 10 then "0" else "") .. rest_seconds
end

-- Obozy i wódz
cgf.every(1000, function()
    local now = cgf.now()
    for _, camp in camps do
        local living = 0
        for _, id in camp.ids do
            if cgf.alive(id) then living += 1 end
        end
        if living > 0 then
            if calm(camp.x, camp.y) then
                for _, id in camp.ids do rest(id) end
            end
        elseif #camp.ids > 0 then
            camp.ids = {}
            camp.back_at = now + CAMP_BACK_MS
        elseif now >= camp.back_at then
            local power = growth()
            for _, slot in camp.list do
                local made = cgf.spawn(slot[1], {team = 3, x = camp.x + slot[2] * camp.side, y = camp.y + slot[3], hp = power, damage = power})
                table.insert(camp.ids, made[1])
            end
        end
    end

    if boss then
        local x, y = cgf.point("wodz")
        if calm(x, y) then rest(boss) end
        cgf.line("wodz", "Herszt czeka na środku")
    elseif now >= boss_at then
        local x, y = cgf.point("wodz")
        local power = growth()
        boss = cgf.spawn("wodz-dzungli", {team = 3, x = x, y = y, hp = power, damage = power})[1]
        cgf.message("Herszt pojawił się na środku dżungli!")
    else
        cgf.line("wodz", "Herszt za " .. clock(boss_at - now))
    end
end)

cgf.on("building_lost", function(_, _, team)
    if team == 1 or team == 2 then broken[3 - team] += 1 end
end)

-- Czwarty bohater drużyny, gdy gra nim komputer, chodzi po obozach, a potem idzie ze stworami dolną linią
local JUNGLE_UNTIL_MS, BOSS_LEVEL = 900000, 11
local goals = {}

local function send(player, key, x, y)
    if goals[player] == key then return end
    goals[player] = key
    cgf.bot_goal(player, x, y)
end

local function front(team)
    local best_x, best_y
    for _, id in cgf.units({team = team, type = MINIONS[team].melee}) do
        local unit = cgf.unit(id)
        if unit and unit.y > 28 and (not best_x or (if team == 1 then unit.x > best_x else unit.x < best_x)) then
            best_x, best_y = unit.x, unit.y
        end
    end
    return best_x, best_y
end

cgf.every(2000, function()
    for player = 7, cgf.players() do
        if cgf.plays(player) and not cgf.human(player) then
            local team = cgf.team(player)
            local hero = cgf.unit(cgf.hero(player))
            if hero and hero.alive then
                local target, near
                if boss and cgf.level(player) >= BOSS_LEVEL then
                    local x, y = cgf.point("wodz")
                    send(player, "wodz", x, y)
                    continue
                end
                if cgf.now() < JUNGLE_UNTIL_MS then
                    for i, camp in camps do
                        if (camp.side == 1) == (team == 1) and #camp.ids > 0 then
                            local dx, dy = camp.x - hero.x, camp.y - hero.y
                            local far = dx * dx + dy * dy
                            if not near or far < near then target, near = i, far end
                        end
                    end
                end
                if target then
                    send(player, "oboz" .. target, camps[target].x, camps[target].y)
                else
                    local x, y = front(team)
                    if x then send(player, "linia" .. cgf.now(), x, y) end
                end
            end
        end
    end
end)

cgf.on("unit_died", function(id, _, _, killer)
    if id ~= boss then return end
    boss = nil
    boss_at = cgf.now() + BOSS_BACK_MS
    if not killer then return end
    local team = cgf.team(killer)
    buff_until[team] = cgf.now() + BOSS_POWER_MS
    for player = 1, cgf.players() do
        if cgf.plays(player) and cgf.team(player) == team then cgf.add_gold(player, BOSS_GOLD) end
    end
    cgf.message("Herszt pokonany! " .. NAMES[team] .. " mają silniejsze stwory.")
end)
