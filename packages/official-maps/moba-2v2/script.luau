-- MOBA: dwie bazy i jedna droga. Wygrywa drużyna, która zburzy nexus przeciwnika.
-- Bohaterów, umiejętności, sklep, wieże i złoto za pokonanych liczy silnik (liczby są w logic.json). Tu są fale stworów.

local FIRST_MS, WAVE_MS, GAP_MS = 10000, 25000, 700
local GROW, GROW_EVERY = 12, 3 -- co trzy fale stwory są mocniejsze o 12 procent
local MINIONS = {
    {melee = "aniol-straznik", ranged = "aniol-lucznik"},
    {melee = "demon-sluga", ranged = "demon-zaklinacz"},
}
local WAVE = {"melee", "melee", "melee", "ranged", "ranged", "ranged"}

local wave, next_at, spawn_at = 0, FIRST_MS, 0
local queue = {}

cgf.on("start", function()
    cgf.wave(0)
    cgf.goal("Zburz nexus przeciwnika")
    for player = 1, cgf.players() do
        cgf.message("Grasz po stronie: " .. (if cgf.team(player) == 1 then "Anioły" else "Demony") .. ". Zburz nexus przeciwnika.", player)
    end
end)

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
    local power = 100 + GROW * ((wave - 1) // GROW_EVERY)
    for team = 1, 2 do
        cgf.spawn(MINIONS[team][role], {team = team, road = 1, back = team == 2, hp = power, damage = power})
    end
end)
