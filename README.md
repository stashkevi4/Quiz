# StashQuiz

Two Ukrainian-language party games for a host and players on separate devices. Go serves the React app, manages each room over WebSockets, and stores games, images and audio clips in SQLite.

## Answer signals

In both games, the host's **Сигнали** bell toggles the sound for the first accepted answer press. This browser remembers the setting. The speaker button mutes all effects. Neither control mutes the song clips. Replay, late presses, surprise questions and reconnects do not trigger another signal. A new attempt after a cancellation or wrong answer can trigger one.

Only the host loads `web/src/buzz.wav`. Its 100 short cues play in random order without replacement. The first 18 are edited Sound effects, 19–69 are original synthesized effects and 70–100 are trimmed and level-matched [Mixkit effects](https://mixkit.co/free-sound-effects/) selected by the host. The Mixkit keys retain the original filenames without the extension. Each entry in `web/src/buzz.json` gives the starting frame and frame count in the 22,050 Hz mono WAV.

## Run from the portable ZIP

The archive includes the built interface and server source. Extract the entire archive on a computer with Go 1.24+ and permission to accept local connections. From the extracted StashQuiz directory run the following commands. The first run needs access to Go dependencies.

```sh
cd server
go run .
```

Open [localhost:8080](http://localhost:8080). If the host lobby shows a network warning, use the player link in that lobby to play in a separate local tab. Phones require an accessible host on the same network.

## Run from source

Install Go 1.24+ and Node.js 22.12+ with npm. From the repository root run

```sh
make run
```

Open [localhost:8080](http://localhost:8080) on the host computer. The server listens on port 8080 on all interfaces so phones on the same local network can join. Use a trusted network. There is no built-in TLS or public account system.

For a different port or database, run `HTTP_ADDR=:18080 DB_PATH=/path/to/game.sqlite make run`. The default database is `server/quiz.sqlite`. Each room and its media persist until you remove the database. A running game can resume after a server restart with the same database and browser storage.

## Deploy on Railway

1. Connect one service to this repository and keep the source directory at the repository root. Leave custom build and start commands empty. [Railway detects the Dockerfile](https://docs.railway.com/builds/dockerfiles) and builds the React frontend and Go server into one image. Go serves the site, API and WebSockets on the same port.
2. Attach a [persistent volume](https://docs.railway.com/volumes) at `/data` **before creating rooms or uploading files**. The container stores the database and media in `/data/quiz.sqlite`. Without the volume, redeploying can erase them. Use a single replica because each running server holds its own live room state.
3. Leave `HTTP_ADDR` and `DB_PATH` unset to use these defaults. The server listens on [Railway's assigned port](https://docs.railway.com/networking/troubleshooting/application-failed-to-respond) and falls back to 8080 locally. Use `/` for an optional HTTP health check.
4. After deployment, use the service's [public networking settings](https://docs.railway.com/networking/public-networking) to generate a domain if needed. Open the HTTPS address to create a game. Anyone with access to the site can create rooms and upload media, so restrict access to your intended group.

To test the same image locally with a separate database, run

```sh
docker build -t stashquiz .
docker run --rm -p 127.0.0.1:18080:18080 -e PORT=18080 -v quizboom-data:/data stashquiz
```

Open [localhost:18080](http://localhost:18080). The named volume keeps the game data when the container exits.

## Guess the song in one second

1. Choose [Вгадай пісню за 1 секунду](http://localhost:8080/#music) on the home screen. The editor opens the bundled playlist unless a nonempty local draft exists. Use **Відновити стандартний плейлист** to restore the bundled rounds or **Новий плейлист** to start from scratch. The server indexes numbered folders in `StashQuiz Music/` at startup and serves `01-hard.mp3`, `02-easy.mp3` and `03-reveal.wav` on demand. Each playlist entry is one round. Add, reorder or remove entries as needed. The editor saves the draft in this browser separately from both quiz drafts.
2. For custom rounds supply **three separate audio files** for each song. Choose a hard hint worth 2 points, an easy hint worth 1 point, and a separate reveal clip. Each clip plays in full, including hints shorter or longer than one second. The editor displays the duration beside each custom upload. Use the play icon to preview it. The browser must be able to decode the files, such as MP3 or WAV. Each file can be up to 48 MiB before conversion and 32 MiB as stereo PCM (about 190 seconds). If an earlier version trimmed or padded a hint, replace it with the original file.
3. Connect shared speakers to the host. Create a room and have each player scan the QR code or use **Приєднатися за кодом**. Players automatically enter the correct game. Only the host receives the audio links. The header sound control affects interface sounds. Music playback uses separate controls on the host.
4. Press **Почати гру**, then play the first clip to enable the buzzers. The first player to press answers aloud. The scoreboard shows the other players’ delays in seconds to three decimal places. The server timestamps receipt, so network latency affects results. Players tied in the earliest millisecond have equal chances in a random draw. As in the classic quiz, **Скасувати натискання** reopens the buzzers after an accidental press, preserving scores and earlier lockouts.
5. Mark a wrong answer to lock only that player out of this hint without deducting points. Others can buzz again. A player can request another clip with **Ще уривок**. The host can unlock the easy hint regardless of the vote count. This clears lockouts and lowers the award from 2 points to 1. Replaying an unlocked clip preserves the award and lockouts.
6. Mark a correct answer to award points and automatically play the reveal clip. Use **Розкрити без балів** to reveal the answer without a winner at any time. Advance with **Наступна пісня**, or show **Підсумки гри** after the last song.

When opening an older four-file playlist, the editor keeps the hard hint, the easiest hint and the reveal. It uses the middle hint if the easiest slot was empty. The original draft stays in browser storage. Existing rooms keep their scores.

The host browser sends only the prepared PCM clips to the server. Files are stored by hash and remain on the server when a draft changes. Keep the room on a trusted network and use audio you have permission to play.

## Christmas game

Open [Різдвяна гра](http://localhost:8080/#christmas) or choose **Класична вікторина → Різдвяна гра** to load three Ukrainian holiday boards with 90 questions and a final about holiday advertising. Open the holiday editor to upgrade a saved one- or two-board draft. The editor keeps host edits and moves the previous second board to third. Start a new room to use the updated quiz.

Round two covers car anagrams, reversed TV show titles, cartoon poster details, Ukrainian memes, drink labels and regional products. The host can read a private hint aloud. Players can zoom in on each image. Drink names stay covered until the question ends.

Round three includes five archival images, five Threads posts and five original illustrations inspired by Ukrainian song lyrics stored with the game. In «Пісня за постером», players can enlarge each wordless illustration to identify the song from details in its lyrics. See [the poster prompts](POSTERS.md). Each presidential greeting ends with a hint about the year being welcomed at midnight. In «Тредс, неси мене», players buzz and say the letter or the reply aloud. The hidden reply appears on the screenshot when the question ends. See [the host key](CHRISTMAS.md) for accepted answers and sources. The holiday draft is separate from the regular editor draft.

## Values and surprises

The holiday quiz uses the printed values on each board. The standard ranges are $200–$1,000 in round one, $300–$1,500 in round two and $400–$2,000 in round three. Categories with custom pricing in an existing draft keep their values. Edits to individual holiday values apply only to that question.

For regular quizzes, assign higher amounts to harder questions within a category. Saving sorts the questions by their value. Values shown in the editor include the previous board’s maximum. A custom change to that maximum also updates all later boards. The standard ranges are $200–$1,000, $1,200–$2,000 and $2,200–$3,000. The stored quiz uses relative values for each round, and the server calculates the displayed and scored amounts.

Three random tiles per game become solo surprises, with at least one per board. If there are fewer than three tiles, all of them become surprises. Their locations are drawn each time play starts and survive a reconnect or server restart. Only the chooser can set the stake, even if the host clicks on their behalf. The stake can be any whole amount from $1 through that board’s highest printed value, regardless of the score or which tiles have already been used. The question is revealed after the stake is locked. The chooser answers aloud immediately and the host can grade the answer directly. There is no buzzer for a solo question. A correct answer earns the stake. An incorrect answer loses it and ends the question. The chooser retains control. Skipping a question as host leaves the score unchanged.

## Play the classic quiz

1. Choose **Класична вікторина**. Use the included quiz, edit individual categories and the final, or choose **З нуля** for a blank template. Select one to three rounds. The sample has six categories per round, five questions per category, and one final. The editor supports up to eight categories per round and eight questions per category. Each question takes text and an optional PNG, JPEG, WebP or GIF up to 5 MB. The editor keeps separate regular and holiday drafts in the browser. Uploads are stored on this server.
2. Select **Створити кімнату**. Players scan the QR code on the host screen or open the LAN address printed by the server and enter the six-digit code. With several network interfaces, the QR code may select the wrong one. Open the app through the correct LAN address before creating the room to use that address for invites.
3. Pick a starting player, press **Почати раунд**, then reveal each category. The host sees a short introduction above the board and can tap a revealed category name to read it again. Edit or clear it in **Опис для ведучого** when preparing the game. Press **До запитань** after reading the last introduction. If the last category has no introduction, the board opens automatically. The chosen player can tap a tile or call out a category and value for the host to open. A crown marks the chooser. Before grading the first answer, the host can use **Скасувати вибір** to restore a mistakenly opened tile and let the same player choose again. A cancelled solo stake is cleared. The host can end a round early after confirmation.
4. Read the question and press **Дозволити відповідати**. Buzzers stay open until a player answers or the host selects **Немає відповіді** to reveal the answer without changing scores. The first buzz gets a verbal answer. Delays are measured from arrival at the server and shown in seconds to three decimal places. Network latency affects the order. The host can check the answer privately and mark the response. A miss costs the question value, locks that player out for the question and immediately reopens the buzzer for the remaining players. A correct player earns the value and chooses next. If nobody succeeds the chooser stays the same.
5. Players bet before seeing the final question. Positive balances allow bets from $1 to the full balance. Nonpositive balances reset to $1 and permit bets up to $1,000. Players submit private text answers. The host closes submissions, grades answers, and reveals the results together. The host can explicitly close either step early. Missing bets then default to $1 and missing answers count as incorrect. A correct answer adds the wager and a miss deducts it. Ties share the rank.

For a local demo, use one host tab and separate player tabs or browser profiles. Each tab keeps its own credentials. Reopen an existing game in the same browser with **Повернутися до гри**. Share only the lobby invite. The host screen can show answer keys and private responses during grading.

## Development and checks

- Run `make backend-run` and `make frontend-run` in separate terminals for Vite with hot reload. Vite proxies the API and WebSockets to port 8080.
- `make backend-test` runs Go tests with the race detector and runs go vet.
- `make frontend-test` builds the app and runs Playwright against Google Chrome and a temporary in-memory SQLite server at 127.0.0.1 port 18087. Install Chrome first. The tests cover mobile play, buzzer timing, grading, GIF uploads, reconnecting, host-controlled questions, two-level music scoring and playlist upgrades.
- `make test` runs both suites.
