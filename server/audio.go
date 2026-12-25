package main

import (
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// The host converts each complete clip to stereo 16-bit PCM without metadata.
const pcmSecond = 44100 * 4
const wavHeader = 44

func validAudio(b []byte) bool {
	u32 := func(i int) int { return int(binary.LittleEndian.Uint32(b[i:])) }
	u16 := func(i int) int { return int(binary.LittleEndian.Uint16(b[i:])) }
	return len(b) > wavHeader && (len(b)-wavHeader)%4 == 0 &&
		string(b[:4]) == "RIFF" && u32(4) == len(b)-8 && string(b[8:16]) == "WAVEfmt " && u32(16) == 16 &&
		u16(20) == 1 && u16(22) == 2 && u32(24) == 44100 && u32(28) == pcmSecond && u16(32) == 4 && u16(34) == 16 &&
		string(b[36:40]) == "data" && u32(40) == len(b)-wavHeader
}
func (s *Server) uploadAudio(w http.ResponseWriter, r *http.Request) {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 32<<20))
	if err != nil {
		http.Error(w, "Розмір аудіо після обробки перевищує 32 МіБ.", 413)
		return
	}
	if !validAudio(b) {
		http.Error(w, "Некоректний аудіофайл", 400)
		return
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(b))
	if _, err = s.db.Exec("INSERT OR IGNORE INTO media VALUES(?,?,?)", hash, "audio/wav", b); err != nil {
		fail(w, err)
		return
	}
	respond(w, map[string]string{"hash": hash})
}

func (s *Server) audio(w http.ResponseWriter, r *http.Request) {
	if path, ok := s.files[r.PathValue("hash")]; ok {
		w.Header().Set("Cache-Control", "private, max-age=86400")
		if strings.HasSuffix(path, ".mp3") {
			w.Header().Set("Content-Type", "audio/mpeg")
		} else {
			w.Header().Set("Content-Type", "audio/wav")
		}
		http.ServeFile(w, r, path)
		return
	}
	var b []byte
	if err := s.db.QueryRow("SELECT content FROM media WHERE hash=? AND mime='audio/wav'", r.PathValue("hash")).Scan(&b); err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "audio/wav")
	w.Header().Set("Cache-Control", "private, max-age=86400")
	w.Write(b)
}

func (s *Server) checkAudio(songs []Song) error {
	for i, song := range songs {
		for j, key := range song.Clips {
			if _, ok := s.files[key]; ok {
				continue
			}
			var present bool
			err := s.db.QueryRow("SELECT EXISTS(SELECT 1 FROM media WHERE hash=? AND mime='audio/wav')", key).Scan(&present)
			if err != nil {
				return errors.New("Не вдалося прочитати аудіо")
			}
			if !present {
				return fmt.Errorf("Раунд %d. Завантажте файл №%d ще раз", i+1, j+1)
			}
		}
	}
	return nil
}
