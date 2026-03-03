const tg = window.Telegram.WebApp;
tg.expand();

if (tg.isVersionAtLeast && tg.isVersionAtLeast('6.1')) {
    tg.setHeaderColor('#2e7d32');
}

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RANK_NAMES = {'6':'6', '7':'7', '8':'8', '9':'9', '10':'10', 'J':'В', 'Q':'Д', 'K':'К', 'A':'Т'};
const VALUES = {'6':6, '7':7, '8':8, '9':9, '10':10, 'J':11, 'Q':12, 'K':13, 'A':14};
const BOT_DELAY = 1500;

// --- ЗВУК ---
const soundManager = {
    ctx: null, enabled: true,
    init: function() {
        if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC(); }
        if (this.ctx.state === 'suspended') this.ctx.resume();
    },
    playTone: function(freq, type, duration, vol=0.1) {
        if (!this.enabled || !this.ctx) return;
        const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, this.ctx.currentTime);
        g.gain.setValueAtTime(vol, this.ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime+duration);
        o.connect(g); g.connect(this.ctx.destination);
        o.start(); o.stop(this.ctx.currentTime+duration);
    },
    playClick: function() { this.playTone(600, 'sine', 0.1); },
    playCard: function() { this.playTone(300, 'triangle', 0.1, 0.05); },
    playWin: function() { if(this.enabled && this.ctx) [523,659,784,1046].forEach((f,i)=>setTimeout(()=>this.playTone(f,'sine',0.4,0.2),i*150)); },
    playLose: function() { if(this.enabled && this.ctx) [300,250,200].forEach((f,i)=>setTimeout(()=>this.playTone(f,'sawtooth',0.5,0.2),i*250)); }
};

// --- STORAGE ---
const storage = {
    get: async function(key, callback) {
        // if (tg.isVersionAtLeast && tg.isVersionAtLeast('6.9')) {
        //     await tg.CloudStorage.getItem(key, (err, val) => {
        //         if (!err && val) callback(val); else callback(localStorage.getItem(key));
        //     });
        // } else {  }
        callback(localStorage.getItem(key));
    },
    set: async function(key, val) {
        // if (tg.isVersionAtLeast && tg.isVersionAtLeast('6.9')) {
        //     await tg.CloudStorage.setItem(key, val, (err, saved) => {});
        // }
        localStorage.setItem(key, val);
    },
    remove: async function(key) {
        // if (tg.isVersionAtLeast && tg.isVersionAtLeast('6.9')) {
        //     await tg.CloudStorage.removeItem(key);
        // }
        localStorage.removeItem(key);
    }
};

// --- APP ---
const app = {
  settings: { botCount: 3, mode: "normal", sound: true, difficulty: "hard" },
  stats: { wins: 0, losses: 0, score: 0 },
  savedGameState: null,
  isGameActive: false,

  init: function () {
    this.loadStats();
    this.loadSettings();
    this.checkSavedGame();
    const el = document.getElementById("game-mode-select");
    if (el) {
      el.addEventListener("change", (e) => {
        if (this.checkGameSettingsChange()) {
          this.setMode(e.target.value);
        } else {
          el.value = this.settings.mode;
        }
      });
    }
    this.updateSettingsUI();
  },

  loadStats: function () {
    storage.get("durak_stats", (data) => {
      if (data) {
        this.stats = JSON.parse(data);
        if (!this.stats.score) this.stats.score = 0;
      }
      this.updateMenuStats();
    });
  },

  loadSettings: function () {
    storage.get("durak_settings", (data) => {
      if (data) {
        const s = JSON.parse(data);
        this.settings = { ...this.settings, ...s };
        if (!this.settings.difficulty) this.settings.difficulty = "medium";
      }
      this.updateSettingsUI();
    });
  },

  saveSettings: function () {
    storage.set("durak_settings", JSON.stringify(this.settings));
  },

  checkSavedGame: function () {
    storage.get("durak_save", (data) => {
      if (data && data !== "null" && data !== "") {
        try {
          this.savedGameState = JSON.parse(data);
          document.getElementById("btn-continue").classList.remove("hidden");
          document.getElementById("btn-newgame").innerText = "▶ НОВАЯ ИГРА";
        } catch (e) {
          this.clearSavedGame();
        }
      } else {
        this.forceClearUI();
      }
    });
  },

  saveGame: function (gameStateStr) {
    if (!this.isGameActive) return;
    storage.set("durak_save", gameStateStr);
  },
  clearSavedGame: function () {
    storage.remove("durak_save");
    this.savedGameState = null;
    this.forceClearUI();
  },
  forceClearUI: function () {
    document.getElementById("btn-continue").classList.add("hidden");
    document.getElementById("btn-newgame").innerText = "▶ ИГРАТЬ";
  },

  saveStats: function (isWin) {
    if (isWin) {
      this.stats.wins++;
      this.stats.score += 100;
    } else {
      this.stats.losses++;
      this.stats.score = Math.max(0, this.stats.score - 50);
    }
    storage.set("durak_stats", JSON.stringify(this.stats));
    this.updateMenuStats();
    this.clearSavedGame();
  },

  getRankName: function (score) {
    if (score < 200) return "Новичок";
    if (score < 500) return "Любитель";
    if (score < 1000) return "Опытный";
    if (score < 2000) return "Мастер";
    if (score < 5000) return "Шулер";
    return "Легенда";
  },

  updateMenuStats: function () {
    const sc = document.getElementById("menu-score");
    if (sc) sc.innerText = `${this.stats.score} очков`;
    const rn = document.getElementById("menu-rank");
    if (rn) rn.innerText = this.getRankName(this.stats.score);
  },

  openSettings: function () {
    document.getElementById("settings-modal").classList.remove("hidden");
    soundManager.init();
  },
  closeSettings: function () {
    document.getElementById("settings-modal").classList.add("hidden");
    soundManager.playClick();
  },

  setBotCount: function (n) {
    if (this.checkGameSettingsChange()) {
      this.settings.botCount = n;
      this.saveSettings();
      this.updateSettingsUI();
      soundManager.playClick();
    }
  },
  setMode: function (m) {
    this.settings.mode = m;
    this.saveSettings();
    this.updateSettingsUI();
    soundManager.playClick();
  },
  setDifficulty: function (d) {
    if (this.checkGameSettingsChange()) {
      this.settings.difficulty = d;
      this.saveSettings();
      this.updateSettingsUI();
      soundManager.playClick();
    }
  },
  toggleSound: function () {
    this.settings.sound = !this.settings.sound;
    soundManager.enabled = this.settings.sound;
    if (this.settings.sound) soundManager.init();
    this.saveSettings();
    this.updateSettingsUI();
    soundManager.playClick();
  },

  updateSettingsUI: function () {
    [1, 2, 3].forEach((n) => {
      const btn = document.getElementById(`btn-bot-${n}`);
      if (btn) {
        if (n === this.settings.botCount) btn.classList.add("active");
        else btn.classList.remove("active");
      }
    });

    // Режим игры
    const sel = document.getElementById("game-mode-select");
    if (sel) sel.value = this.settings.mode;

    // Сложность
    const diffBtns = ["easy", "medium", "hard"];
    diffBtns.forEach((diff) => {
      const btn = document.getElementById(`btn-diff-${diff}`);
      if (btn) {
        if (diff === this.settings.difficulty) btn.classList.add("active");
        else btn.classList.remove("active");
      }
    });

    // Звук
    const snd = document.getElementById("btn-sound");
    if (snd) {
      snd.innerText = this.settings.sound ? "ВКЛЮЧЕН 🔊" : "ВЫКЛЮЧЕН 🔇";
      snd.classList.toggle("active", this.settings.sound);
    }
  },

  startGame: function () {
    if (
      this.savedGameState &&
      !confirm("Начать новую игру? Текущее сохранение будет удалено.")
    )
      return;
    soundManager.init();
    this.clearSavedGame();
    this.isGameActive = true;
    document.getElementById("main-menu").classList.add("hidden");
    document.getElementById("game-screen").classList.remove("hidden");
    game.startNewGame(
      this.settings.botCount,
      this.settings.mode,
      this.settings.difficulty
    );
    soundManager.playClick();
  },

  continueGame: function () {
    if (!this.savedGameState) return;
    soundManager.init();
    this.isGameActive = true;
    document.getElementById("main-menu").classList.add("hidden");
    document.getElementById("game-screen").classList.remove("hidden");
    game.loadFromState(this.savedGameState);
    soundManager.playClick();
  },

  toMenu: function () {
    if (this.isGameActive) {
      if (!confirm("Выйти в меню? Прогресс будет потерян.")) return;
      this.clearSavedGame();
    }
    this.isGameActive = false;
    document.getElementById("game-screen").classList.add("hidden");
    document.getElementById("main-menu").classList.remove("hidden");
    this.checkSavedGame();
  },
  checkGameSettingsChange: function () {
    if (this.savedGameState) {
      if (
        confirm(
          "При изменении режима игры текущая сохраненная игра будет удалена. Продолжить?"
        )
      ) {
        this.clearSavedGame();
        return true;
      }
      return false;
    }
    return true;
  },
  exitGame: function () {
    tg.close();
  },
  showStats: function () {
    document.getElementById("stat-wins").innerText = this.stats.wins;
    document.getElementById("stat-losses").innerText = this.stats.losses;
    document.getElementById("stat-score").innerText = this.stats.score;
    document.getElementById("stat-rank").innerText = this.getRankName(
      this.stats.score
    );
    document.getElementById("stats-modal").classList.remove("hidden");
    soundManager.playClick();
  },
  closeStats: function () {
    document.getElementById("stats-modal").classList.add("hidden");
    soundManager.playClick();
  },
};

class Card {
    constructor(suit, rank) {
        this.suit = suit; this.rank = rank; this.value = VALUES[rank];
        this.isRed = (suit === '♥' || suit === '♦'); this.name = RANK_NAMES[rank];
    }
}

class DurakGame {
    constructor() {
        this.players = []; this.deck = []; this.trump = null; this.table = [];
        this.attackerIdx = 0; this.defenderIdx = 1; 
        this.selectedCardIdx = null; 
        this.gameMode = 'normal';
        this.difficulty = 'medium';
        this.playerPassedToss = false;
        this.isTaking = false;
        this.boutDefenderCardLimit = 0;
    }

    startNewGame(botCount, mode, diff) {
        this.gameMode = mode;
        this.difficulty = diff;
        this.playerPassedToss = false;
        this.isTaking = false;
        this.boutDefenderCardLimit = 0;
        this.table = [];
        this.selectedCardIdx = null;
        this.players = [{ id:0, visualId:'me', type:'human', name:"Вы", hand:[], isOut: false }];
        
        const botNames = ["Женя", "Лиза", "Коля"];
        const setup = [
            [{id:1, vid:'p2'}],
            [{id:1, vid:'p1'}, {id:2, vid:'p3'}],
            [{id:1, vid:'p1'}, {id:2, vid:'p2'}, {id:3, vid:'p3'}]
        ][botCount-1];

        setup.forEach((s, i) => {
            const skill = 0.60 + Math.random() * 0.25; 
            this.players.push({ id:s.id, visualId:s.vid, type:'bot', name:botNames[i], hand:[], isOut: false, skill: skill });
        });

        this.createDeck();
        this.dealCards(6);
        this.determineFirstAttacker();
        this.updateVisualVisibility();
        this.saveGameState();
        this.updateUI();
        this.processTurn();
    }

    loadFromState(state) {
        this.gameMode = state.gameMode;
        this.difficulty = state.difficulty || 'medium';
        this.attackerIdx = state.attackerIdx;
        this.defenderIdx = state.defenderIdx;
        this.playerPassedToss = state.playerPassedToss;
        this.isTaking = state.isTaking || false;
        this.boutDefenderCardLimit = state.boutDefenderCardLimit || 0;
        
        this.trump = new Card(state.trump.suit, state.trump.rank);
        this.deck = state.deck.map(c => new Card(c.suit, c.rank));
        
        this.players = state.players.map(p => {
            p.hand = p.hand.map(c => new Card(c.suit, c.rank));
            if (p.type === 'bot' && !p.skill) p.skill = 0.7;
            return p;
        });

        this.table = state.table.map(pair => ({
            attack: new Card(pair.attack.suit, pair.attack.rank),
            defend: pair.defend ? new Card(pair.defend.suit, pair.defend.rank) : null
        }));

        this.updateVisualVisibility();
        this.updateUI();
        this.processTurn();
    }

    saveGameState() {
        if(!app.isGameActive) return; 
        const state = {
            gameMode: this.gameMode,
            difficulty: this.difficulty,
            players: this.players,
            deck: this.deck,
            trump: this.trump,
            table: this.table,
            attackerIdx: this.attackerIdx,
            defenderIdx: this.defenderIdx,
            playerPassedToss: this.playerPassedToss,
            isTaking: this.isTaking,
            boutDefenderCardLimit: this.boutDefenderCardLimit
        };
        app.saveGame(JSON.stringify(state));
    }

    getCurrentBoutCardLimit() {
        const defender = this.players[this.defenderIdx];
        if (!defender) return 0;
        if (this.table.length === 0) return defender.hand.length;
        return this.boutDefenderCardLimit || defender.hand.length;
    }

    rememberBoutLimit() {
        if (this.table.length === 0) {
            const defender = this.players[this.defenderIdx];
            this.boutDefenderCardLimit = defender ? defender.hand.length : 0;
        }
    }

    canTransferToNextDefender() {
        const nextDefenderIdx = this.getNextActiveIndex(this.defenderIdx);
        const nextDefender = this.players[nextDefenderIdx];
        if (!nextDefender || nextDefender.isOut) return false;
        const cardsAfterTransfer = this.table.length + 1;
        return nextDefender.hand.length >= cardsAfterTransfer;
    }

    getBestTossCardIndex(player) {
        let tossIdx = -1;
        let minWeight = 100;

        player.hand.forEach((c, i) => {
            if (!this.canAttack(c)) return;
            if (!this.evaluateToss(player, c, this.isTaking)) return;
            const w = this.getCardWeight(c);
            if (w < minWeight) {
                minWeight = w;
                tossIdx = i;
            }
        });

        return tossIdx;
    }

    tryOtherBotToss() {
        for (let i = 1; i < this.players.length; i++) {
            if (i === this.attackerIdx || i === this.defenderIdx) continue;
            const bot = this.players[i];
            if (bot.isOut || bot.type !== 'bot') continue;

            const tossIdx = this.getBestTossCardIndex(bot);
            if (tossIdx !== -1) {
                this.showMessage(`${bot.name.toUpperCase()} ПОДКИНУЛ`);
                this.playCard(i, tossIdx, 'attack');
                return true;
            }
        }
        return false;
    }

    updateVisualVisibility() {
        ['p1','p2','p3'].forEach(vid => {
            const el = document.getElementById(vid);
            const player = this.players.find(p => p.visualId === vid);
            if (!player) { el.classList.add('inactive'); el.style.opacity = '0'; return; }
            el.classList.remove('inactive'); el.style.opacity = '1';
            if (player.isOut) {
                el.style.opacity = '0.4'; el.querySelector('.name-tag').innerText = "✅ " + player.name;
                const z = el.querySelector('.hand'); if(z) z.innerHTML = '';
            } else { el.querySelector('.name-tag').innerText = player.name; }
        });
    }

    createDeck() {
        this.deck = [];
        for(let s of SUITS) for(let r of RANKS) this.deck.push(new Card(s, r));
        for (let i = this.deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
        }
        this.trump = this.deck[0];
    }

    determineFirstAttacker() {
        this.attackerIdx = 0; 
        this.defenderIdx = 1;
    }

    getNextActiveIndex(currentIdx) {
        let next = (currentIdx + 1) % this.players.length;
        let loops = 0;
        while (this.players[next].isOut && loops < this.players.length) {
            next = (next + 1) % this.players.length;
            loops++;
        }
        return next;
    }

    dealCards(cnt) {
        let p = this.attackerIdx;
        if (this.players[p].isOut) p = this.getNextActiveIndex(p);
        let anyDealt = false;
        let activeCount = this.players.filter(pl => !pl.isOut).length;
        let attempts = 0;
        while (attempts < activeCount && this.deck.length > 0) {
            if (!this.players[p].isOut) {
                while(this.players[p].hand.length < cnt && this.deck.length > 0) {
                    this.players[p].hand.push(this.deck.pop()); anyDealt = true;
                }
                this.sortHand(this.players[p].hand);
            }
            p = (p + 1) % this.players.length;
            if (!this.players[p].isOut) attempts++;
        }
        if(anyDealt) soundManager.playCard();
    }

    sortHand(h) {
        h.sort((a,b) => {
            const valA = a.value + (a.suit === this.trump.suit ? 20 : 0);
            const valB = b.value + (b.suit === this.trump.suit ? 20 : 0);
            return valA - valB;
        });
    }

    getCardWeight(card) {
        let weight = card.value;
        if (card.suit === this.trump.suit) weight += 20; 
        return weight;
    }

    // --- AI LOGIC ---
    evaluateToss(bot, card, isTaking) {
        if (this.difficulty === 'easy') return true;
        const isSmartMove = Math.random() < bot.skill; 
        if (!isSmartMove && this.difficulty !== 'hard') return true; 

        const isTrump = card.suit === this.trump.suit;
        const isHighValue = card.value >= 12;

        if (isTaking) {
            if (isTrump && bot.hand.length > 1) return false;
            if (isHighValue && !isTrump && bot.hand.length < 6) return false;
            return true; 
        } 
        if (isTrump && this.deck.length > 0) return false;
        return true;
    }

    getBestAttackCard(hand) {
        if (hand.length === 0) return -1;
        if (this.difficulty === 'easy') return Math.floor(Math.random() * hand.length);

        if (this.difficulty === 'medium') {
            let bestIdx = 0; let minWeight = 100;
            hand.forEach((c, i) => {
                let w = this.getCardWeight(c);
                if (w < minWeight) { minWeight = w; bestIdx = i; }
            });
            return bestIdx;
        }

        if (this.difficulty === 'hard') {
            const ranks = {};
            hand.forEach((c, i) => {
                if (!ranks[c.rank]) ranks[c.rank] = [];
                ranks[c.rank].push({ index: i, weight: this.getCardWeight(c) });
            });
            for (let r in ranks) {
                if (ranks[r].length >= 2) {
                    if (ranks[r].every(x => x.weight < 20) || this.deck.length === 0) return ranks[r][0].index;
                }
            }
            let bestIdx = 0; let minWeight = 100;
            hand.forEach((c, i) => {
                let w = this.getCardWeight(c);
                if (w < minWeight) { minWeight = w; bestIdx = i; }
            });
            return bestIdx;
        }
        return 0;
    }

    getBestDefenseCard(hand, attackCard) {
        const candidates = hand.map((c, i) => ({ card: c, index: i })).filter(item => this.canBeat(attackCard, item.card));
        if (candidates.length === 0) return -1; 
        if (this.difficulty === 'easy') return candidates[0].index;

        candidates.forEach(cand => {
            let weight = this.getCardWeight(cand.card);
            // PRO-LOGIC: "Закрытие рядов"
            // Если карта закрывает существующий ранг на столе (чтобы не накидали новых), даем бонус
            if (this.difficulty === 'hard') {
                const rankExists = this.table.some(p => p.attack.rank === cand.card.rank || (p.defend && p.defend.rank === cand.card.rank));
                if (rankExists) weight -= 15; // Сильный приоритет
            }
            cand.weight = weight;
        });

        // Сортируем по весу (самая дешевая или тактически выгодная первая)
        candidates.sort((a, b) => a.weight - b.weight);
        return candidates[0].index;
    }

    // --- БОТЫ ---
   botAttack() {
        if (!app.isGameActive || this.attackerIdx === 0) return;
        if (!this.isTaking && !this.table.every(p => p.defend) && this.table.length > 0) return;

        const bot = this.players[this.attackerIdx];
        const defender = this.players[this.defenderIdx];
        const unbeatenCount = this.table.filter(p => !p.defend).length;
        
        if (this.players[this.attackerIdx].hand.length === 0 && this.isTableCovered()) {
            this.showMessage("БИТО!");
            setTimeout(() => { if(app.isGameActive) this.endBout(false); }, 1000);
            return;
        }

        // Если бот-защитник забирает или мы просто подкидываем
        // Нельзя кидать больше карт, чем осталось в руке у защитника
        if (unbeatenCount >= defender.hand.length) {
            if (this.isTaking) {
                this.takeCards(this.defenderIdx);
            } else if (this.isTableCovered()) {
                this.showMessage("БИТО!");
                setTimeout(() => { if(app.isGameActive) this.endBout(false); }, 1500);
            }
            return; 
        }

        if (defender.hand.length === 0) { this.endBout(false); return; }

        if (this.table.length === 0) {
            const idx = this.getBestAttackCard(bot.hand);
            if (idx !== -1) this.botPlayCard(idx, 'attack');
            return;
        }

        let tossIdx = this.getBestTossCardIndex(bot);

        let cardsOnTable = this.table.length - (this.isTaking ? 0 : this.table.filter(p=>p.defend).length);
        
        if (tossIdx !== -1 && this.table.length < 6 && defender.hand.length > cardsOnTable) {
            this.botPlayCard(tossIdx, 'attack');
        } else {
            const player = this.players[0];
            const playerCanToss = !player.isOut && player.hand.some(c => this.canAttack(c));
            
            if (playerCanToss && !this.playerPassedToss && this.defenderIdx !== 0 && defender.hand.length > 0) {
                this.isProcessing = false; // Освобождаем ход для игрока
                this.showMessage("ВАШ ХОД! ПОДКИНЕТЕ?");
                this.updateUI();
                return;
            }

            // Если игрок уже сказал "не буду" или не может подкинуть,
            // проверяем, могут ли подкинуть другие боты
            if (!this.playerPassedToss) {
                // Проверяем других ботов (не текущего атакующего и не защищающегося)
                let otherBotCanToss = false;
                for (let i = 1; i < this.players.length; i++) {
                    if (i !== this.attackerIdx && i !== this.defenderIdx && !this.players[i].isOut) {
                        const otherBot = this.players[i];
                        if (otherBot.hand.some(c => this.canAttack(c))) {
                            otherBotCanToss = true;
                            break;
                        }
                    }
                }
                
                if (otherBotCanToss) {
                    this.showMessage("СОПЕРНИКИ РЕШАЮТ...");
                    setTimeout(() => {
                        if (!app.isGameActive) return;
                        if (!this.tryOtherBotToss()) {
                            if (this.isTaking) this.takeCards(this.defenderIdx);
                            else if (this.isTableCovered()) this.endBout(false);
                        }
                    }, BOT_DELAY);
                    return;
                }
            }

            // Если никто не может/не хочет подкидывать
            if (this.isTaking) {
                this.takeCards(this.defenderIdx);
            } else {
                this.showMessage("БИТО!");
                setTimeout(() => { if(app.isGameActive) this.endBout(false); }, 1500);
            }
        }
    }

    botDefend() {
        if (!app.isGameActive) return;
        const bot = this.players[this.defenderIdx];
        if (this.isTaking && this.players[this.defenderIdx].type === 'bot') return;

        const attack = this.getLastUnbeaten();
        if (!attack || this.players[this.defenderIdx].type !== 'bot') return;

        if (this.gameMode === 'transfer' && this.table.every(p => !p.defend) && this.canTransferToNextDefender()) {
            const tIdx = bot.hand.findIndex(c => c.rank === attack.rank);
            if (tIdx !== -1) { 
                if (this.difficulty !== 'easy' || Math.random() > 0.3) { this.botPlayCard(tIdx, 'transfer'); return; }
            }
        }

        const bestIdx = this.getBestDefenseCard(bot.hand, attack);

        if (bestIdx !== -1) {
            this.botPlayCard(bestIdx, 'defend');
        } else {
            this.isTaking = true;
            this.showMessage(`${bot.name.toUpperCase()} БЕРЁТ...`);
            this.isProcessing = false;
            this.updateUI();
            const att = this.players[this.attackerIdx];
            if (att.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botAttack(); }, 1000);
        }
    }

    botPlayCard(idx, type) {
        const activeIdx = (type==='transfer'||type==='defend') ? this.defenderIdx : this.attackerIdx;
        const bot = this.players[activeIdx];
        const card = bot.hand.splice(idx, 1)[0];
        soundManager.playCard();

        if (type === 'transfer') {
            this.rememberBoutLimit();
            this.table.push({ attack: card, defend: null });
            this.showMessage("ПЕРЕВОД!");
            this.attackerIdx = this.defenderIdx;
            this.defenderIdx = this.getNextActiveIndex(this.defenderIdx);
            this.boutDefenderCardLimit = Math.min(this.boutDefenderCardLimit, this.players[this.defenderIdx].hand.length);
        } else if (type === 'attack') {
            this.rememberBoutLimit();
            this.table.push({ attack: card, defend: null });
            this.playerPassedToss = false; 
        } else {
            const pair = this.table.find(p => !p.defend);
            if(pair) pair.defend = card;
        }
        
        this.updateUI();

        if (type === 'defend' && bot.hand.length === 0 && this.deck.length > 0) {
             setTimeout(() => { if(app.isGameActive) this.endBout(false); }, 500); return;
        }
        

        if (type === 'transfer') {
             const newDef = this.players[this.defenderIdx];
             if (newDef.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botDefend(); }, BOT_DELAY);
             return;
        }

        if (type === 'defend') {
             if (this.table.every(p=>p.defend)) {
                 const att = this.players[this.attackerIdx];
                 if (att.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botAttack(); }, BOT_DELAY);
             } else {
                 setTimeout(() => { if(app.isGameActive) this.botDefend(); }, BOT_DELAY);
             }
        } else if (type === 'attack') {
             if (this.isTaking) {
                 const att = this.players[this.attackerIdx];
                 if (att.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botAttack(); }, BOT_DELAY);
                 return;
             }
             const nextDef = this.players[this.defenderIdx];
             if (nextDef.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botDefend(); }, BOT_DELAY);
        }
    }

    processTurn() {
        if(!app.isGameActive) return;
        this.selectedCardIdx = null; 
        this.updateUI();

        const att = this.players[this.attackerIdx];
        const def = this.players[this.defenderIdx];

        if (this.isTaking) {
            if (att.type === 'bot') {
                this.isProcessing = true; // Захватываем управление
                setTimeout(() => { 
                    this.isProcessing = false; 
                    if(app.isGameActive) this.botAttack(); 
                }, BOT_DELAY);
            }
            return;
        }

        if(att.type === 'bot' && this.table.every(p => p.defend)) {
            this.isProcessing = true;
            setTimeout(() => { 
                this.isProcessing = false; 
                if(app.isGameActive) this.botAttack(); 
            }, BOT_DELAY);
        }
        else if(def.type === 'bot' && this.table.some(p => !p.defend)) {
            this.isProcessing = true;
            setTimeout(() => { 
                this.isProcessing = false; 
                if(app.isGameActive) this.botDefend(); 
            }, BOT_DELAY);
        }
    }

    // --- ИГРОК ---
    selectCard(idx) {
        if(this.isProcessing || this.players[0].type !== 'human') return;
        if(this.players[0].isOut) return; 
        soundManager.playClick();
        this.selectedCardIdx = (this.selectedCardIdx === idx) ? null : idx;
        this.updateUI();
    }

    playerButtonAction() {
        if(this.isProcessing || this.selectedCardIdx === null) return;
        if(this.selectedCardIdx === null) return;
        soundManager.playClick();
        const cardIdx = this.selectedCardIdx;
        const card = this.players[0].hand[cardIdx];

        if (this.attackerIdx === 0 || this.isTaking || this.defenderIdx !== 0) {
            if (this.canAttack(card)) {
                this.playCard(0, cardIdx, 'attack');
            } else {
                this.showMessage("НЕЛЬЗЯ ПОДКИНУТЬ (ЛИМИТ ИЛИ РАНГ)");
                this.selectedCardIdx = null; 
                this.updateUI();
            }
        } 
        else if(this.defenderIdx === 0) {
            if(this.gameMode === 'transfer' && this.table.length > 0 && this.table.every(p => !p.defend) && card.rank === this.table[0].attack.rank) {
                if (this.canTransferToNextDefender()) this.playCard(0, cardIdx, 'transfer');
                else {
                    this.showMessage("НЕЛЬЗЯ ПЕРЕВЕСТИ (НЕ ХВАТИТ КАРТ У СЛЕДУЮЩЕГО)");
                    this.selectedCardIdx = null;
                    this.updateUI();
                }
            } else {
                const targetPair = this.findBestTarget(card);
                if(targetPair) this.playCard(0, cardIdx, 'defend', targetPair);
                else { this.showMessage("ЭТОЙ НЕ ПОБИТЬ"); this.selectedCardIdx = null; this.updateUI(); }
            }
        }
        else {
            if (this.canAttack(card)) this.playCard(0, cardIdx, 'attack');
            else this.showMessage("НЕЛЬЗЯ ПОДКИНУТЬ");
        }
    }

    findBestTarget(card) {
        const candidates = this.table.filter(p => !p.defend && this.canBeat(p.attack, card));
        if (candidates.length === 0) return null;
        if (candidates.length === 1) return candidates[0];
        candidates.sort((a, b) => {
            const aSuitMatch = (a.attack.suit === card.suit);
            const bSuitMatch = (b.attack.suit === card.suit);
            if (aSuitMatch && !bSuitMatch) return -1;
            if (!aSuitMatch && bSuitMatch) return 1;
            if (card.suit === this.trump.suit) {
                const aIsTrump = (a.attack.suit === this.trump.suit);
                const bIsTrump = (b.attack.suit === this.trump.suit);
                if (aIsTrump && !bIsTrump) return -1; 
                if (!aIsTrump && bIsTrump) return 1;
            }
            return b.attack.value - a.attack.value;
        });
        return candidates[0];
    }

    playCard(playerId, cardIdx, type, targetPair = null) {
        const p = this.players[playerId];
        const card = p.hand.splice(cardIdx, 1)[0];
        
        this.selectedCardIdx = null; 
        soundManager.playCard();

        if (type === 'transfer') {
            this.rememberBoutLimit();
            this.table.push({ attack: card, defend: null });
            this.showMessage("ПЕРЕВОД!");
            this.attackerIdx = this.defenderIdx;
            this.defenderIdx = this.getNextActiveIndex(this.defenderIdx);
            this.boutDefenderCardLimit = Math.min(this.boutDefenderCardLimit, this.players[this.defenderIdx].hand.length);
        } else if (type === 'attack') {
            this.rememberBoutLimit();
            this.table.push({ attack: card, defend: null });
        } else { 
            const pair = targetPair || this.table.find(p => !p.defend);
            if(pair) pair.defend = card;
        }

        if (playerId === 0 && type === 'attack') this.playerPassedToss = false; 

        this.updateUI();
    
        if (type === 'defend' && p.hand.length === 0) { setTimeout(() => { if(app.isGameActive) this.endBout(false); }, 500); return; }
        
        if (type === 'transfer') {
             const newDef = this.players[this.defenderIdx];
             if (newDef.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botDefend(); }, BOT_DELAY);
             return; 
        }

        if (type === 'defend') {
             if (this.table.every(p=>p.defend)) {
                 const att = this.players[this.attackerIdx];
                 if (att.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botAttack(); }, BOT_DELAY);
             } else {
                 if (this.players[this.defenderIdx].type === 'bot') setTimeout(() => { if(app.isGameActive) this.botDefend(); }, BOT_DELAY);
             }
        }
        
        if (type === 'attack') {
             if (this.isTaking) {
                 const att = this.players[this.attackerIdx];
                 if (att.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botAttack(); }, BOT_DELAY);
                 return;
             }
             const nextDef = this.players[this.defenderIdx];
             if (nextDef.type === 'bot') setTimeout(() => { if(app.isGameActive) this.botDefend(); }, BOT_DELAY);
        }
    }

    playerPass() {
        if(this.isProcessing) return;

        soundManager.playClick();
        // Если игрок - атакующий
        if (this.attackerIdx === 0) {
            if (this.isTaking) {
                this.takeCards(this.defenderIdx);
            } else {
                if (this.table.length > 0 && this.isTableCovered()) this.endBout(false);
            }
        }
        // Если игрок - защищающийся
        else if (this.defenderIdx === 0) {
            this.isTaking = true;
            this.updateUI();
            this.showMessage("ВЫ БЕРЁТЕ...");
            const att = this.players[this.attackerIdx];
            if (att.type === 'bot') setTimeout(() => {
                if (app.isGameActive) this.botAttack();
            }, 1000);
        }
        // Если игрок просто подкидывающий (не основной атакующий)
        else {
            this.playerPassedToss = true;
            this.showMessage("ВЫ: ПАС");
            this.updateUI();

            // Проверяем, может ли КТО-ТО еще из ботов подкинуть
            let anyoneElseCanToss = false;
            this.players.forEach((p, idx) => {
                if (idx !== this.defenderIdx && !p.isOut && p.type === 'bot') {
                    if (p.hand.some(c => this.canAttack(c))) anyoneElseCanToss = true;
                }
            });

            if (!anyoneElseCanToss) {
                // Если никто не подкидывает и бот забирает - завершаем
                if (this.isTaking) {
                    setTimeout(() => {
                        if (app.isGameActive) this.takeCards(this.defenderIdx);
                    }, BOT_DELAY);
                }
                // Если все отбито - бито
                else if (this.isTableCovered()) {
                    setTimeout(() => {
                        if (app.isGameActive) this.endBout(false);
                    }, BOT_DELAY);
                }
                // Если не отбито и бот еще не "взял" - пусть бот думает дальше
                else {
                    const def = this.players[this.defenderIdx];
                    if (def.type === 'bot') setTimeout(() => {
                        if (app.isGameActive) this.botDefend();
                    }, BOT_DELAY);
                }
            } else {
                // Если другие боты могут подкинуть, запускаем цикл атак ботов
                const att = this.players[this.attackerIdx];
                if (att.type === 'bot') setTimeout(() => {
                    if (app.isGameActive) this.botAttack();
                }, BOT_DELAY);
            }
        }
    }

    canAnyBotToss() {
        for (let i = 1; i < this.players.length; i++) {
            if (i !== this.defenderIdx && !this.players[i].isOut) {
                const bot = this.players[i];
                if (bot.hand.some(c => this.canAttack(c))) {
                    return true;
                }
            }
        }
        return false;
    }

    canAttack(c) {
        const defender = this.players[this.defenderIdx];
        if (!defender) return false;

        // 1. Проверка на общее количество карт на столе (макс 6)
        if (this.table.length >= 6) return false;

        // 2. Проверка по количеству карт у защитника
        // Считаем, сколько карт ему ЕЩЕ нужно отбить (непокрытые карты на столе)
        const unbeatenCount = this.table.filter(p => !p.defend).length;
        // Если бот забирает, он всё равно не может взять больше, чем у него было карт на начало хода
        const limit = this.getCurrentBoutCardLimit();
        if (this.table.length >= limit) return false;

        if (unbeatenCount >= defender.hand.length && !this.isTaking) return false;
        // Если бот УЖЕ нажал "беру", мы можем подкинуть только столько, сколько у него осталось места в руке
        if (this.isTaking && unbeatenCount >= defender.hand.length) return false;

        // 3. Стандартная проверка на наличие ранга на столе
        if (this.table.length === 0) return true;

        const cardRank = String(c.rank);
        const tableRanks = new Set();
        
        this.table.forEach(pair => {
            if (pair.attack) tableRanks.add(String(pair.attack.rank));
            if (pair.defend) tableRanks.add(String(pair.defend.rank));
        });

        return tableRanks.has(cardRank);
    }
    canBeat(att, def) {
        if (def.suit === this.trump.suit && att.suit !== this.trump.suit) return true;
        return (def.suit === att.suit && def.value > att.value);
    }
    getLastUnbeaten() { const pair = this.table.find(p => !p.defend); return pair ? pair.attack : null; }
    findMinCard(hand) {
        let idx = -1; let min = 100;
        hand.forEach((c, i) => { let v = c.value + (c.suit === this.trump.suit ? 20 : 0); if (v < min) { min = v; idx = i; } });
        return idx;
    }
    isTableCovered() { return this.table.every(p => p.defend !== null); }

    takeCards(pid) {
        soundManager.playCard();
        this.table.forEach(p => {
            this.players[pid].hand.push(p.attack);
            if(p.defend) this.players[pid].hand.push(p.defend);
        });
        this.endBout(true);
    }

    endBout(took) {
        this.table = []; 
        this.playerPassedToss = false;
        this.isTaking = false;
        this.isProcessing = false;
        this.boutDefenderCardLimit = 0;

        this.dealCards(6);
        this.updateStatus(); 

        if (this.checkWin()) return; 
        if (took) {
            this.attackerIdx = this.getNextActiveIndex(this.defenderIdx);
        } else {
            this.attackerIdx = this.defenderIdx;
        }

        this.defenderIdx = this.getNextActiveIndex(this.attackerIdx);
        this.saveGameState(); 
        this.processTurn();
    }

    updateStatus() {
        if (this.deck.length === 0 && this.table.length === 0) {
            this.players.forEach(p => { 
                if (p.hand.length === 0 && !p.isOut) {
                    p.isOut = true; 
                }
            });
            this.updateVisualVisibility();
        }
    }

    checkWin() {
        if (this.deck.length > 0) return false;

        this.updateStatus();
        const human = this.players[0];

        if (human.isOut) {
            app.isGameActive = false; 
            soundManager.playWin();
            setTimeout(() => { alert("Победа! (+100 очков)"); app.saveStats(true); app.toMenu(); }, 500);
            return true;
        }
        
        // Проверка на проигрыш (остался один активный игрок)
        const activePlayers = this.players.filter(p => !p.isOut);
        if (activePlayers.length === 1) {
            const lastPlayer = activePlayers[0];
            if (lastPlayer.id === 0) { // Если этот последний - вы
                app.isGameActive = false; 
                soundManager.playLose();
                setTimeout(() => { alert("Вы дурак! (-50 очков)"); app.saveStats(false); app.toMenu(); }, 500);
                return true;
            }
        }
        return false;
    }

    showMessage(text) {
        const el = document.getElementById('big-message');
        el.innerText = text; el.classList.remove('hidden');
        setTimeout(() => el.classList.add('hidden'), 3000);
    }

    highlightActivePlayer() {
        ['.name-tag.me', '#p1 .name-tag', '#p2 .name-tag', '#p3 .name-tag'].forEach(s => {
            const el = document.querySelector(s); if(el) el.classList.remove('active-turn');
        });
        let active;
        if (this.isTaking) active = this.defenderIdx;
        else if (this.table.length > 0 && this.table.some(p => !p.defend)) active = this.defenderIdx;
        else active = this.attackerIdx;
        
        const p = this.players[active];
        let sel = (p.id === 0) ? '.name-tag.me' : `#${p.visualId} .name-tag`;
        const el = document.querySelector(sel); if(el) el.classList.add('active-turn');
    }

    updateUI() {
        document.getElementById('deck-count').innerText = this.deck.length;
        const tIcon = document.getElementById('trump-icon');
        if(this.trump) {
            tIcon.innerText = this.trump.suit;
            tIcon.style.color = (this.trump.suit === '♥' || this.trump.suit === '♦') ? '#d32f2f' : 'black';
        }
        this.highlightActivePlayer();
        const mainBtn = document.getElementById('action-btn');
        const secBtn = document.getElementById('pass-btn');
        mainBtn.className = "main-btn"; mainBtn.disabled = true; secBtn.classList.remove('visible');

        if (this.attackerIdx === 0) {
            if (this.table.length > 0) {
                if (this.isTaking) { secBtn.innerText = "ПУСТЬ БЕРЕТ"; secBtn.classList.add('visible'); }
                else if (this.isTableCovered()) { secBtn.innerText = "БИТО"; secBtn.classList.add('visible'); }
            }
            if (this.selectedCardIdx !== null) {
                mainBtn.innerText = "ПОЙТИ ЭТОЙ КАРТОЙ"; mainBtn.classList.add('ready'); mainBtn.disabled = false;
            } else {
                if (this.table.length === 0) { mainBtn.innerText = "ВЫБЕРИТЕ КАРТУ"; mainBtn.classList.add('active-info'); }
                else {
                    if (this.isTaking) { mainBtn.innerText = "ПОДКИДЫВАЙТЕ ЕЩЁ"; }
                    else if (!this.isTableCovered()) { mainBtn.innerText = "ЖДИТЕ ОТВЕТА..."; mainBtn.disabled = true; }
                    else {
                        const hasCard = this.players[0].hand.some(c => this.canAttack(c));
                        if(hasCard) mainBtn.innerText = "ПОДКИДЫВАЙТЕ КАРТУ";
                        else { mainBtn.innerText = "ВЫБЕРИТЕ КАРТУ ИЛИ БИТО ->"; mainBtn.disabled = true; }
                    }
                }
            }
        } 
        else if (this.defenderIdx === 0) {
            if (this.isTaking) { mainBtn.innerText = "ВЫ БЕРЕТЕ..."; mainBtn.disabled = true; } 
            else {
                if (this.selectedCardIdx !== null) {
                    const card = this.players[0].hand[this.selectedCardIdx];
                    const canTransfer = (this.gameMode === 'transfer' && this.table.length > 0 && this.table.every(p => !p.defend) && card.rank === this.table[0].attack.rank);
                    mainBtn.innerText = canTransfer ? "ПЕРЕВЕСТИ" : "ОТБИТЬСЯ ЭТОЙ";
                    mainBtn.classList.add('ready'); mainBtn.disabled = false;
                } else {
                    const attack = this.getLastUnbeaten();
                    if (attack) {
                        mainBtn.innerText = "ВЗЯТЬ (НА ВАС ИДУТ)"; mainBtn.classList.add('active-info'); mainBtn.disabled = false;
                        mainBtn.onclick = () => { if(this.selectedCardIdx !== null) this.playerButtonAction(); else this.playerPass(); };
                    } else mainBtn.innerText = "ЖДИТЕ ХОДА...";
                }
            }
        } 
        else {
            const hasCard = !this.players[0].isOut && this.players[0].hand.some(c => this.canAttack(c));
            if (this.selectedCardIdx !== null) {
                mainBtn.innerText = "ПОДКИНУТЬ ЭТУ"; mainBtn.classList.add('ready'); mainBtn.disabled = false;
            } else {
                if (hasCard && !this.playerPassedToss && (this.isTableCovered() || this.isTaking) && this.table.length > 0) {
                    mainBtn.innerText = "ВЫБЕРИТЕ КАРТУ"; mainBtn.disabled = true; secBtn.innerText = "НЕ БУДУ"; secBtn.classList.add('visible');
                } else { mainBtn.innerText = "ХОДЯТ СОПЕРНИКИ..."; }
            }
        }

        const tbl = document.getElementById('active-table'); tbl.innerHTML = '';
        this.table.forEach(pair => {
            const d = document.createElement('div'); d.className='pair';
            d.innerHTML = this.renderCard(pair.attack, 'attack');
            if(pair.defend) d.innerHTML += this.renderCard(pair.defend, 'defend');
            tbl.appendChild(d);
        });

        this.players.forEach(p => {
            if(p.type === 'bot') {
                const z = document.getElementById(p.visualId).querySelector('.hand');
                if(z) { z.innerHTML = ''; p.hand.forEach(() => { z.innerHTML += '<div class="card-back"></div>'; }); }
            }
        });

        const my = document.getElementById('my-hand'); my.innerHTML = '';
        this.players[0].hand.forEach((c, i) => {
            const el = document.createElement('div');
            const isSelected = (this.selectedCardIdx === i);
            el.className = `card ${c.isRed ? 'red' : 'black'} ${isSelected ? 'selected' : ''}`;
            el.innerHTML = `
                <div class="top-idx"><span>${c.name}</span><span>${c.suit}</span></div>
                <div class="center-suit">${c.suit}</div>
                <div class="bot-idx"><span>${c.name}</span><span>${c.suit}</span></div>`;
            el.onclick = () => this.selectCard(i);
            my.appendChild(el);
        });
    }

    renderCard(c, type) {
        return `<div class="card ${type} ${c.isRed ? 'red' : 'black'}">
             <div class="top-idx"><span>${c.name}</span><span>${c.suit}</span></div>
             <div class="center-suit">${c.suit}</div>
             <div class="bot-idx"><span>${c.name}</span><span>${c.suit}</span></div>
        </div>`;
    }
}
app.init();
const game = new DurakGame();
