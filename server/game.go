package main

import (
	"errors"
	"math/rand/v2"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	lobby     = "lobby"
	revealing = "revealing"
	board     = "board"
	pricing   = "pricing"
	reading   = "reading"
	buzzing   = "buzzing"
	judging   = "judging"
	solution  = "solution"
	betting   = "betting"
	writing   = "writing"
	grading   = "grading"
	finished  = "finished"
)

type Question struct {
	Value  int    `json:"value,omitempty"`
	Text   string `json:"text"`
	Answer string `json:"answer"`
	Hint   string `json:"hint,omitempty"`
	Image  string `json:"image,omitempty"`
}
type Category struct {
	Name        string     `json:"name"`
	Description string     `json:"description,omitempty"`
	Questions   []Question `json:"questions"`
}
type Quiz struct {
	Mode   string       `json:"mode,omitempty"`
	Songs  []Song       `json:"songs,omitempty"`
	Theme  string       `json:"theme,omitempty"`
	Rounds [][]Category `json:"rounds"`
	Topic  string       `json:"topic"`
	Final  Question     `json:"final"`
}

var imagePath = regexp.MustCompile(`^(/api/images/[0-9a-f]{64}|/pictures/[a-z-]+\.(svg|jpg|png|webp))$`)

func validText(s string, max int) bool {
	return strings.TrimSpace(s) != "" && utf8.RuneCountInString(s) <= max
}
func (q Question) valid() bool {
	return validText(q.Text, 1000) && validText(q.Answer, 500) &&
		utf8.RuneCountInString(q.Hint) <= 320 && (q.Image == "" || imagePath.MatchString(q.Image))
}
func (q Quiz) validate() error {
	if q.Mode == "music" {
		return q.validatePlaylist()
	}
	if q.Mode != "" || len(q.Songs) != 0 {
		return errors.New("Невідомий тип гри")
	}
	if len(q.Rounds) < 1 || len(q.Rounds) > 3 {
		return errors.New("Оберіть від одного до трьох раундів")
	}
	for _, round := range q.Rounds {
		if len(round) < 1 || len(round) > 8 {
			return errors.New("У раунді має бути від 1 до 8 категорій")
		}
		names := map[string]bool{}
		for _, cat := range round {
			name := strings.ToLower(strings.TrimSpace(cat.Name))
			if !validText(cat.Name, 60) || names[name] {
				return errors.New("Укажіть різні назви категорій у раунді")
			}
			names[name] = true
			if utf8.RuneCountInString(cat.Description) > 320 {
				return errors.New("Скоротіть опис категорії до 320 символів")
			}
			if len(cat.Questions) < 1 || len(cat.Questions) > 8 {
				return errors.New("У категорії має бути від 1 до 8 запитань")
			}
			values := map[int]bool{}
			for _, item := range cat.Questions {
				if !item.valid() {
					return errors.New("Заповніть запитання й відповіді в усіх раундах")
				}
				if item.Value < 1 || item.Value > 100000 || values[item.Value] {
					return errors.New("Вартість запитань у категорії має бути різною, від 1 до 100 000")
				}
				values[item.Value] = true
			}
		}
	}
	if !validText(q.Topic, 60) || !q.Final.valid() {
		return errors.New("Укажіть тему, запитання й відповідь для фіналу")
	}
	return nil
}

type Player struct {
	ID       string
	Token    string
	Name     string
	Score    int
	Reset    bool
	Bet      int
	Response string
	Correct  *bool
}

func (p Player) limit() int {
	if p.Reset {
		return 1000
	}
	return p.Score
}

type Buzz struct {
	ID    string `json:"id"`
	Delay int64  `json:"delay"`
}

type spot struct {
	Round, Category, Index int
}

// Reserve one random tile on each board, then draw any remaining surprises
// without replacement. Small custom games may have fewer than three tiles.
func (q Quiz) surprises() []spot {
	var selected, pool []spot
	for r, round := range q.Rounds {
		var tiles []spot
		for c, cat := range round {
			for i := range cat.Questions {
				tiles = append(tiles, spot{r, c, i})
			}
		}
		pick := rand.IntN(len(tiles))
		selected = append(selected, tiles[pick])
		pool = append(pool, slices.Delete(tiles, pick, pick+1)...)
	}
	for len(selected) < 3 && len(pool) > 0 {
		pick := rand.IntN(len(pool))
		selected = append(selected, pool[pick])
		pool = slices.Delete(pool, pick, pick+1)
	}
	return selected
}

type Game struct {
	Music     MusicState
	Host      string
	Quiz      Quiz
	Players   []Player
	Phase     string
	Turn      int
	Round     int
	Revealed  int
	Chooser   string
	Used      [][]bool
	Surprises []spot
	Stake     int
	Base      int
	Maximum   int
	Category  int
	Index     int
	Attempted []string
	First     int64
	Buzzes    []Buzz
	Outcome   string
}

func (g *Game) player(id string) *Player {
	for i, p := range g.Players {
		if p.ID == id {
			return &g.Players[i]
		}
	}
	return nil
}
func (g *Game) join(name string) (*Player, error) {
	name = strings.TrimSpace(name)
	if g.Phase != lobby {
		return nil, errors.New("Гра вже почалася")
	}
	if !validText(name, 24) {
		return nil, errors.New("Укажіть ім’я до 24 символів")
	}
	for _, p := range g.Players {
		if strings.EqualFold(name, p.Name) {
			return nil, errors.New("Таке ім’я вже є у грі")
		}
	}
	g.Players = append(g.Players, Player{ID: randomID(8), Name: name, Token: randomID(32)})
	return &g.Players[len(g.Players)-1], nil
}

func (g *Game) advance(phase string) {
	g.Phase = phase
	g.Turn++
}
func (g *Game) startRound() {
	g.Revealed = 0
	g.Used = nil
	g.Base = g.Maximum
	// Holiday boards store the printed prices directly, including round two's 1.5× scale.
	if g.Quiz.Theme == "christmas" {
		g.Base = 0
	}
	g.Maximum = 0
	g.Stake = 0
	for _, cat := range g.Quiz.Rounds[g.Round] {
		g.Used = append(g.Used, make([]bool, len(cat.Questions)))
		for _, q := range cat.Questions {
			g.Maximum = max(g.Maximum, g.Base+q.Value)
		}
	}
	g.advance(revealing)
}
func (g *Game) complete() bool {
	for _, column := range g.Used {
		if slices.Contains(column, false) {
			return false
		}
	}
	return true
}
func (g *Game) question() Question {
	q := g.Quiz.Rounds[g.Round][g.Category].Questions[g.Index]
	q.Value += g.Base
	if g.Stake > 0 {
		q.Value = g.Stake
	}
	return q
}
func (g *Game) openBuzzer() {
	g.Buzzes = nil
	g.First = 0
	g.advance(buzzing)
}
func (g *Game) resolve(outcome string) {
	g.Outcome = outcome
	g.advance(solution)
}

type Action struct {
	Type     string `json:"type"`
	Turn     int    `json:"turn"`
	Player   string `json:"player"`
	Category int    `json:"category"`
	Index    int    `json:"index"`
	Correct  bool   `json:"correct"`
	Bet      int    `json:"bet"`
	Answer   string `json:"answer"`
	Force    bool   `json:"force"`
}

var invalid = errors.New("Ця дія зараз недоступна")

// The first buzz moves into judging without changing the turn. Other presses
// on this attempt can still be timed, but cannot replace the winner.
func (g *Game) act(id string, a Action, now time.Time) error {
	if a.Turn != g.Turn {
		return invalid
	}
	if a.Type == "cancelBuzz" {
		if id != "host" || g.Phase != judging || g.Stake != 0 || len(g.Buzzes) == 0 || g.Buzzes[0].ID != a.Player {
			return invalid
		}
		// Later presses only measure delays. Reopen the race without undoing earlier penalties.
		g.First, g.Buzzes = 0, nil
		if g.Quiz.Mode == "music" {
			g.advance(listening)
		} else {
			g.advance(buzzing)
		}
		return nil
	}
	if g.Quiz.Mode == "music" && a.Type != "again" && a.Type != "remove" {
		return g.musicAction(id, a, now.UnixMilli())
	}
	if id != "host" {
		p := g.player(id)
		if p == nil {
			return invalid
		}
		switch {
		case a.Type == "pick" && g.Phase == board && id == g.Chooser:
			return g.pick(a)
		case a.Type == "price" && g.Phase == pricing && id == g.Chooser:
			if a.Bet < 1 || a.Bet > g.Maximum {
				return errors.New("Сума має бути від 1 до максимальної вартості на полі")
			}
			g.Stake = a.Bet
			g.advance(judging)
		case a.Type == "buzz" && (g.Phase == buzzing || g.Phase == judging):
			if g.Stake > 0 || slices.Contains(g.Attempted, id) {
				return invalid
			}
			for _, b := range g.Buzzes {
				if b.ID == id {
					return invalid
				}
			}
			if g.Phase == buzzing {
				g.First = now.UnixMilli()
				g.Phase = judging
			}
			g.Buzzes = append(g.Buzzes, Buzz{id, max(0, now.UnixMilli()-g.First)})
		case a.Type == "bet" && g.Phase == betting && p.Bet == 0:
			if a.Bet < 1 || a.Bet > p.limit() {
				return errors.New("Ставка поза дозволеними межами")
			}
			p.Bet = a.Bet
		case a.Type == "write" && g.Phase == writing && p.Response == "":
			if !validText(a.Answer, 500) {
				return errors.New("Укажіть відповідь до 500 символів")
			}
			p.Response = strings.TrimSpace(a.Answer)
		default:
			return invalid
		}
		return nil
	}
	switch {
	case a.Type == "remove" && g.Phase == lobby:
		i := slices.IndexFunc(g.Players, func(p Player) bool { return p.ID == a.Player })
		if i < 0 {
			return invalid
		}
		g.Players = slices.Delete(g.Players, i, i+1)
	case a.Type == "start" && g.Phase == lobby:
		if g.player(a.Player) == nil {
			return errors.New("Оберіть, хто починає")
		}
		g.Chooser = a.Player
		g.Surprises = g.Quiz.surprises()
		g.startRound()
	case a.Type == "reveal" && g.Phase == revealing && g.Revealed < len(g.Used):
		g.Revealed++
		// Give the host time to read the last introduction before enabling picks.
		if g.Revealed == len(g.Used) && strings.TrimSpace(g.Quiz.Rounds[g.Round][g.Revealed-1].Description) == "" {
			g.advance(board)
		} else {
			g.Turn++
		}
	case a.Type == "beginBoard" && g.Phase == revealing && g.Revealed == len(g.Used):
		g.advance(board)
	case a.Type == "pick" && g.Phase == board:
		return g.pick(a)
	case a.Type == "cancelPick" && len(g.Attempted) == 0 &&
		(g.Phase == pricing || g.Phase == reading || g.Phase == buzzing || (g.Phase == judging && g.Stake > 0)):
		g.Used[g.Category][g.Index] = false
		g.Stake = 0
		g.advance(board)
	case a.Type == "open" && g.Phase == reading:
		g.openBuzzer()
	case a.Type == "judge" && g.Phase == judging:
		responder := g.Chooser
		if g.Stake == 0 {
			responder = g.Buzzes[0].ID
		}
		p := g.player(responder)
		g.Attempted = append(g.Attempted, p.ID)
		value := g.question().Value
		if a.Correct {
			p.Score += value
			g.Chooser = p.ID
			g.resolve("correct")
		} else {
			p.Score -= value
			if g.Stake > 0 || len(g.Attempted) == len(g.Players) {
				g.resolve("missed")
			} else {
				g.openBuzzer()
			}
		}
	case a.Type == "skip" && g.Phase == pricing:
		// An absent chooser must not block the game or expose the hidden clue.
		g.advance(board)
	case a.Type == "skip" && (g.Phase == reading || (g.Phase == judging && g.Stake > 0)):
		g.resolve("skipped")
	case a.Type == "skip" && g.Phase == buzzing:
		g.resolve("unanswered")
	case a.Type == "back" && g.Phase == solution:
		g.advance(board)
	case a.Type == "next" && (g.Phase == board || (g.Phase == solution && g.complete())):
		if !g.complete() && !a.Force {
			return errors.New("У раунді ще є запитання")
		}
		if g.Round+1 < len(g.Quiz.Rounds) {
			g.Round++
			g.startRound()
		} else {
			for i := range g.Players {
				p := &g.Players[i]
				if p.Score <= 0 {
					p.Score = 1
					p.Reset = true
				}
			}
			g.advance(betting)
		}
	case a.Type == "question" && g.Phase == betting:
		if !a.Force && slices.ContainsFunc(g.Players, func(p Player) bool { return p.Bet == 0 }) {
			return errors.New("Ще не всі зробили ставку")
		}
		for i := range g.Players {
			if g.Players[i].Bet == 0 {
				g.Players[i].Bet = 1
			}
		}
		g.advance(writing)
	case a.Type == "close" && g.Phase == writing:
		if !a.Force && slices.ContainsFunc(g.Players, func(p Player) bool { return p.Response == "" }) {
			return errors.New("Ще не всі відповіли")
		}
		for i := range g.Players {
			if g.Players[i].Response == "" {
				g.Players[i].Correct = new(bool)
			}
		}
		g.advance(grading)
	case a.Type == "grade" && g.Phase == grading:
		p := g.player(a.Player)
		if p == nil || p.Response == "" {
			return invalid
		}
		p.Correct = &a.Correct
	case a.Type == "results" && g.Phase == grading:
		for _, p := range g.Players {
			if p.Correct == nil {
				return errors.New("Оцініть усі відповіді")
			}
		}
		for i := range g.Players {
			p := &g.Players[i]
			if *p.Correct {
				p.Score += p.Bet
			} else {
				p.Score -= p.Bet
			}
		}
		g.advance(finished)
	case a.Type == "again" && g.Phase == finished:
		for i, p := range g.Players {
			g.Players[i] = Player{ID: p.ID, Token: p.Token, Name: p.Name}
		}
		*g = Game{Host: g.Host, Quiz: g.Quiz, Players: g.Players, Phase: lobby, Turn: g.Turn + 1}
	default:
		return invalid
	}
	return nil
}

func (g *Game) pick(a Action) error {
	c, i := a.Category, a.Index
	if c < 0 || c >= len(g.Used) || i < 0 || i >= len(g.Used[c]) || g.Used[c][i] {
		return invalid
	}
	g.Category, g.Index = c, i
	g.Used[c][i] = true
	g.Attempted = nil
	g.Buzzes = nil
	g.Outcome = ""
	g.Stake = 0
	if slices.Contains(g.Surprises, spot{g.Round, c, i}) {
		g.advance(pricing)
	} else {
		g.advance(reading)
	}
	return nil
}
