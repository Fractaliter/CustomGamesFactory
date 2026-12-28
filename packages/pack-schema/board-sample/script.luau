local COUNT = cgf.players()
local TIME = 30000
local chosen, score = {}, {}
local round = 0

local function hand(player) return "hand" .. player end
local function value(piece) return tonumber(string.sub(cgf.face(piece), 2)) end

local function deal()
    round += 1
    chosen = {}
    local all = {}
    for player = 1, COUNT do
        table.insert(all, player)
        cgf.label(player, "Lewy: " .. score[player])
    end
    cgf.ask(all, TIME)
    cgf.goal("Runda " .. round .. " z 5: wybierz kartę")
    for player = 1, COUNT do cgf.pick(player, hand(player)) end
end

local function reveal()
    local best, list = 0, {}
    for player = 1, COUNT do
        cgf.move(chosen[player], "table")
        local now = value(chosen[player])
        if now > best then best, list = now, {} end
        if now == best then table.insert(list, player) end
    end
    for _, player in list do
        score[player] += 1
        cgf.message("{" .. player .. "} bierze lewę")
    end
    print("runda " .. round .. ": najwyższa " .. best)
    cgf.turn(nil)
    cgf.after(2000, function()
        for _, piece in cgf.pieces("table") do cgf.move(piece, "used") end
        if round < 5 then return deal() end
        local top, winners = 0, {}
        for player = 1, COUNT do
            if score[player] > top then top, winners = score[player], {} end
            if score[player] == top then table.insert(winners, player) end
        end
        cgf.win(table.unpack(winners))
    end)
end

local function choose(player, place)
    chosen[player] = cgf.at(hand(player), place)
    if cgf.done(player) == 0 then reveal() end
end

cgf.on("pick", function(player, zone, place) choose(player, place) end)
cgf.on("timeout", function(player) choose(player, 1) end)
cgf.on("bot", function(player) cgf.choose(player, hand(player), cgf.random(1, #cgf.pieces(hand(player)))) end)

cgf.on("start", function()
    cgf.zone("deck", {kind = "stack", see = "none"})
    cgf.zone("table", {title = "Stół"})
    cgf.zone("used", {kind = "stack", see = "none"})
    for _, suit in {"c", "d", "h", "s"} do for rank = 2, 14 do cgf.piece(suit .. rank, "deck") end end
    cgf.shuffle("deck")
    for player = 1, COUNT do
        score[player] = 0
        cgf.zone(hand(player), {owner = player})
        for _ = 1, 5 do cgf.move(cgf.top("deck"), hand(player)) end
    end
    deal()
end)
