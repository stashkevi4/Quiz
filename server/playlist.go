package main

import (
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

type bundledClip struct {
	Hash string `json:"hash"`
	Name string `json:"name"`
}
type bundledTrack struct {
	Title string        `json:"title"`
	Clips []bundledClip `json:"clips"`
}

// Index only the three game clips per numbered folder, never full recordings.
func (s *Server) indexPlaylist(root string) error {
	dirs, err := os.ReadDir(root)
	if err != nil {
		return err
	}
	s.files = make(map[string]string)
	for _, dir := range dirs {
		if !dir.IsDir() || strings.HasPrefix(dir.Name(), ".") {
			continue
		}
		prefix := fmt.Sprintf("%02d - ", len(s.playlist)+1)
		title, ok := strings.CutPrefix(dir.Name(), prefix)
		if !ok || !validText(title, 160) {
			return fmt.Errorf("invalid playlist folder %q", dir.Name())
		}
		track := bundledTrack{Title: title}
		for _, name := range []string{"01-hard.mp3", "02-easy.mp3", "03-reveal.wav"} {
			path := filepath.Join(root, dir.Name(), name)
			data, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			if len(data) == 0 {
				return fmt.Errorf("empty clip %s", path)
			}
			hash := fmt.Sprintf("%x", sha256.Sum256(data))
			s.files[hash] = path
			track.Clips = append(track.Clips, bundledClip{hash, name})
		}
		s.playlist = append(s.playlist, track)
	}
	if len(s.playlist) == 0 {
		return fmt.Errorf("empty playlist in %s", root)
	}
	return nil
}
