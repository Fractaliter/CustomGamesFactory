-- Oblężenie: czterej bohaterowie bronią nexusa przed falami z trzech dróg.
-- Ruch, walkę, umiejętności i sklep liczy silnik. Tu są fale, wodzowie, koniec meczu i miejsca bohaterów komputera.

local FIRST_MS, WAVE_MS, GAP_MS, BREAK_MS = 15000, 50000, 600, 8000
local GROW = 4 -- o tyle procent mocniejsza jest każda następna fala
local NORTH, MIDDLE, SOUTH = 1, 2, 3

-- {jednostka, liczba na jednej drodze, droga}. Bez drogi: na każdej.
local WAVES = {
    {name = "Pełzacze", {"pelzacz", 5}},
    {name = "Zwiad", {"pelzacz", 4}, {"biegacz", 3}},
    {name = "Słudzy", {"sluga", 5}},
    {name = "Zaklinacze", {"sluga", 4}, {"zaklinacz", 3}},
    {name = "Szturm północy", {"biegacz", 3}, {"pancerny", 3, NORTH}, {"zaklinacz", 3, NORTH}},
    {name = "Rój", {"pelzacz", 9}, {"biegacz", 4}},
    {name = "Pancerni", {"pancerny", 2}, {"sluga", 3}},
    {name = "Herszt", {"herszt", 1, MIDDLE}, {"sluga", 4}, {"zaklinacz", 2}},
    {name = "Szturm południa", {"pelzacz", 4}, {"pancerny", 4, SOUTH}, {"zaklinacz", 4, SOUTH}},
    {name = "Gończy", {"biegacz", 9}},
    {name = "Ciężka piechota", {"pancerny", 3}, {"zaklinacz", 3}},
    {name = "Wielki rój", {"pelzacz", 10}, {"sluga", 5}},
    {name = "Trzy kolumny", {"pancerny", 3}, {"sluga", 4}, {"zaklinacz", 4}},
    {name = "Ostatni szturm", {"biegacz", 6}, {"pancerny", 4}, {"zaklinacz", 4}},
    {name = "Kościany Kolos", {"kolos", 1, MIDDLE}, {"sluga", 5}, {"zaklinacz", 3}, {"herszt", 1, NORTH}},
}

local wave, next_at, spawn_at = 0, FIRST_MS, 0
local nexus = cgf.units({role = "nexus"})[1]
local queues, posts = {}, {}
for road = 1, cgf.roads() do
    queues[road] = {}
    -- Tu droga wchodzi na dziedziniec. Miejsca są na mapie.
    local x, y = cgf.point("brama-" .. road)
    posts[road] = {x = x, y = y}
end

-- Napastnicy na mapie, bez przywołanych bestii.
local function attackers()
    local list = {}
    for _, id in cgf.units({team = 2}) do
        local unit = cgf.unit(id)
        if unit.role ~= "summon" then table.insert(list, unit) end
    end
    return list
end

local function waiting()
    local count = 0
    for _, queue in queues do count += #queue end
    return count
end

local function call_wave()
    wave += 1
    for _, group in ipairs(WAVES[wave]) do
        for road = 1, #queues do
            if group[3] == nil or group[3] == road then
                for _ = 1, group[2] do table.insert(queues[road], group[1]) end
            end
        end
    end
    cgf.message("Fala " .. wave .. ": " .. WAVES[wave].name)
end

-- Z każdej bramy wychodzi naraz jeden.
local function open_gates()
    local power = 100 + GROW * (wave - 1)
    for road, queue in queues do
        if #queue > 0 then cgf.spawn(table.remove(queue, 1), {team = 2, road = road, hp = power, damage = power}) end
    end
end

-- Liczone w tysięcznych kafelka, żeby wynik był całkowity.
local function gap(a, b)
    local x, y = math.floor((a.x - b.x) * 1000 + 0.5), math.floor((a.y - b.y) * 1000 + 0.5)
    return x * x + y * y
end

-- Każdy bohater komputera trzyma swoją drogę. Zostawia ją, gdy nexus jest w niebezpieczeństwie,
-- a gdy na jego drodze jest cisza, idzie tam, gdzie napastnicy zaszli najdalej.
local function lead_bots(foes)
    local home = cgf.unit(nexus)
    local first
    local busy = {}
    for _, foe in foes do
        busy[foe.road] = true
        foe.gap = gap(foe, home)
        if first == nil or foe.gap < first.gap then first = foe end
    end
    local danger = false
    if first then
        local reach = math.floor((6 + first.radius + home.radius) * 1000 + 0.5)
        danger = first.gap <= reach * reach
    end
    for player = 1, cgf.players() do
        if cgf.plays(player) and not cgf.human(player) then
            local own = (player - 1) % #posts + 1
            local post = posts[own]
            if danger then post = first elseif first and not busy[own] then post = posts[first.road] end
            cgf.bot_goal(player, post.x, post.y)
        end
    end
end

local function show(foes)
    cgf.wave(wave, #WAVES, foes)
    if wave >= #WAVES then
        cgf.goal("ostatnia fala, pokonajcie wszystkich")
    else
        cgf.goal("następna fala za " .. math.max(0, math.ceil((next_at - cgf.now()) / 1000)) .. " s: " .. WAVES[wave + 1].name)
    end
end

cgf.on("start", function() cgf.message("Brońcie nexusa. Demony idą trzema drogami.") end)

cgf.every(100, function()
    local now = cgf.now()
    local foes = attackers()
    if wave > 0 and #foes + waiting() == 0 then
        if wave >= #WAVES then
            cgf.goal("Nexus przetrwał wszystkie fale.")
            cgf.win(1)
            return
        end
        -- Po szybko pokonanej fali nikt nie czeka długo.
        next_at = math.min(next_at, now + BREAK_MS)
    end
    if wave < #WAVES and now >= next_at then
        next_at = now + WAVE_MS
        spawn_at = now
        call_wave()
    end
    if now >= spawn_at and waiting() > 0 then
        spawn_at = now + GAP_MS
        open_gates()
        foes = attackers()
    end
    lead_bots(foes)
    show(#foes + waiting())
end)
