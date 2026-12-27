package main

// Only this projection is sent over the socket. Tokens, unopened questions
// and other players' private submissions stay on the server.
type participant struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Online    bool   `json:"online"`
	Score     int    `json:"score"`
	Reset     bool   `json:"reset"`
	HasBet    bool   `json:"hasBet"`
	HasAnswer bool   `json:"hasAnswer"`
	Bet       int    `json:"bet,omitempty"`
	Response  string `json:"response,omitempty"`
	Correct   *bool  `json:"correct,omitempty"`
}
type tile struct {
	Value int  `json:"value"`
	Used  bool `json:"used"`
	Image bool `json:"image"`
}
type column struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Tiles       []tile `json:"tiles"`
}
type view struct {
	Music      *musicView    `json:"music,omitempty"`
	Theme      string        `json:"theme,omitempty"`
	Surprise   bool          `json:"surprise,omitempty"`
	Maximum    int           `json:"maximum,omitempty"`
	Me         string        `json:"me"`
	Phase      string        `json:"phase"`
	Turn       int           `json:"turn"`
	Players    []participant `json:"players"`
	Round      int           `json:"round"`
	Total      int           `json:"total"`
	Chooser    string        `json:"chooser"`
	Categories []column      `json:"categories,omitempty"`
	Revealed   int           `json:"revealed"`
	Complete   bool          `json:"complete"`
	Topic      string        `json:"topic,omitempty"`
	Question   *Question     `json:"question,omitempty"`
	Buzzes     []Buzz        `json:"buzzes"`
	Attempted  []string      `json:"attempted"`
	Outcome    string        `json:"outcome,omitempty"`
}

func (g *Game) snapshot(id string, online map[string]bool) view {
	v := view{Me: id, Phase: g.Phase, Turn: g.Turn, Round: g.Round + 1, Total: len(g.Quiz.Rounds), Chooser: g.Chooser, Players: []participant{}}
	host := id == "host"
	v.Theme = g.Quiz.Theme
	for _, p := range g.Players {
		u := participant{ID: p.ID, Name: p.Name, Online: online[p.ID], Score: p.Score, Reset: p.Reset, HasBet: p.Bet > 0, HasAnswer: p.Response != ""}
		if p.ID == id || g.Phase == finished || (host && g.Phase == grading) {
			u.Bet = p.Bet
			u.Response = p.Response
		}
		if g.Phase == finished || (host && g.Phase == grading) {
			u.Correct = p.Correct
		}
		v.Players = append(v.Players, u)
	}
	if g.Quiz.Mode == "music" {
		v.musicSnapshot(g, host)
		return v
	}
	switch g.Phase {
	case lobby:
	case board, revealing:
		v.Revealed = g.Revealed
		v.Complete = g.complete()
		for c, cat := range g.Quiz.Rounds[g.Round] {
			var col column
			if c < g.Revealed {
				col.Name = cat.Name
				if host {
					col.Description = cat.Description
				}
			}
			for i, q := range cat.Questions {
				col.Tiles = append(col.Tiles, tile{g.Base + q.Value, g.Used[c][i], c < g.Revealed && q.Image != ""})
			}
			v.Categories = append(v.Categories, col)
		}
	case pricing:
		v.Surprise = true
		v.Maximum = g.Maximum
		v.Topic = g.Quiz.Rounds[g.Round][g.Category].Name
	case reading, buzzing, judging, solution:
		v.Surprise = g.Stake > 0
		v.Complete = g.complete()
		v.Topic = g.Quiz.Rounds[g.Round][g.Category].Name
		q := g.question()
		if !host {
			q.Hint = ""
			if g.Phase != solution {
				q.Answer = ""
			}
		}
		v.Question = &q
		v.Buzzes = g.Buzzes
		v.Outcome = g.Outcome
		v.Attempted = g.Attempted
	case betting, writing, grading, finished:
		v.Topic = g.Quiz.Topic
		if g.Phase != betting {
			q := g.Quiz.Final
			q.Hint = ""
			if !host && g.Phase != finished {
				q.Answer = ""
			}
			v.Question = &q
		}
	}
	return v
}
