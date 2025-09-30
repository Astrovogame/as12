const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Serve static files from public directory
app.use(express.static('public'));

// Health check endpoint for deployment
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Store active rooms
const rooms = new Map();

// Store leaderboard scores (in production, use a database)
const leaderboard = [];

// Matchmaking queue for automatic player matching
const matchmakingQueue = [];

// Function to find match and create room automatically
function processMatchmaking() {
    if (matchmakingQueue.length >= 2) {
        const player1 = matchmakingQueue.shift();
        const player2 = matchmakingQueue.shift();
        
        // Create room automatically
        const roomCode = generateUniqueRoomCode();
        const room = {
            code: roomCode,
            players: [
                {
                    ws: player1.ws,
                    name: player1.name,
                    ready: false,
                    score: 0,
                    coins: 0,
                    alive: true,
                    id: 1,
                    skin: player1.skin || 'default',
                    level: player1.level || 1
                },
                {
                    ws: player2.ws,
                    name: player2.name,
                    ready: false,
                    score: 0,
                    coins: 0,
                    alive: true,
                    id: 2,
                    skin: player2.skin || 'default',
                    level: player2.level || 1
                }
            ],
            gameStarted: false,
            seed: null,
            startTime: null
        };

        rooms.set(roomCode, room);
        console.log(`Matchmaking: Created room ${roomCode} for ${player1.name} vs ${player2.name}`);

        // Attach room info to players
        player1.ws.playerInfo = { room: room, name: player1.name, id: 1 };
        player2.ws.playerInfo = { room: room, name: player2.name, id: 2 };

        // Notify both players they've been matched
        player1.ws.send(JSON.stringify({
            type: 'matchmaking_found',
            roomCode: roomCode,
            players: room.players.map(p => ({ name: p.name, ready: p.ready, id: p.id, skin: p.skin, level: p.level }))
        }));
        
        player2.ws.send(JSON.stringify({
            type: 'matchmaking_found', 
            roomCode: roomCode,
            players: room.players.map(p => ({ name: p.name, ready: p.ready, id: p.id, skin: p.skin, level: p.level }))
        }));

        // Broadcast room update to both
        broadcastToRoom(room, {
            type: 'room_updated',
            players: room.players.map(p => ({ name: p.name, ready: p.ready, id: p.id, skin: p.skin, level: p.level }))
        });
    }
}

// Debug endpoint to list active rooms
app.get('/debug/rooms', (req, res) => {
    const roomList = Array.from(rooms.entries()).map(([code, room]) => ({
        code,
        playerCount: room.players.length,
        playerNames: room.players.map(p => p.name),
        gameStarted: room.gameStarted
    }));
    res.json({ 
        totalRooms: rooms.size, 
        rooms: roomList 
    });
});

// Generate random room code
function generateRoomCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

// Generate unique room code
function generateUniqueRoomCode() {
    let code;
    do {
        code = generateRoomCode();
    } while (rooms.has(code));
    return code;
}

// WebSocket connection handling
wss.on('connection', (ws) => {
    console.log('New WebSocket connection');

    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data);
            // Attach room information to the player object for easier access
            if (message.roomCode) {
                const room = rooms.get(message.roomCode);
                if (room) {
                    const player = room.players.find(p => p.ws === ws);
                    if (player) {
                        player.room = room; // Attach room to player
                    }
                }
            }
            handleMessage(ws, message);
        } catch (error) {
            console.error('Error parsing message:', error);
        }
    });

    ws.on('close', () => {
        // Remove player from matchmaking queue when they disconnect
        const queueIndex = matchmakingQueue.findIndex(p => p.ws === ws);
        if (queueIndex !== -1) {
            matchmakingQueue.splice(queueIndex, 1);
            console.log(`Player removed from matchmaking queue. Queue length: ${matchmakingQueue.length}`);
        }
        
        // Remove player from room when they disconnect
        for (const [roomCode, room] of rooms.entries()) {
            const playerIndex = room.players.findIndex(p => p.ws === ws);
            if (playerIndex !== -1) {
                room.players.splice(playerIndex, 1);

                // Notify remaining player
                if (room.players.length > 0) {
                    room.players[0].ws.send(JSON.stringify({
                        type: 'player_left',
                        message: 'Opponent disconnected'
                    }));
                }

                // Only remove empty rooms if game hasn't started, or delay removal
                if (room.players.length === 0) {
                    if (!room.gameStarted) {
                        // Remove empty rooms immediately if game never started
                        setTimeout(() => {
                            if (rooms.has(roomCode) && rooms.get(roomCode).players.length === 0) {
                                console.log(`Deleting empty room ${roomCode} (game never started). Total rooms: ${rooms.size - 1}`);
                                rooms.delete(roomCode);
                            }
                        }, 5000); // 5 second delay
                    } else {
                        // Keep rooms alive longer if game was in progress
                        setTimeout(() => {
                            if (rooms.has(roomCode) && rooms.get(roomCode).players.length === 0) {
                                console.log(`Deleting empty room ${roomCode} (game was in progress). Total rooms: ${rooms.size - 1}`);
                                rooms.delete(roomCode);
                            }
                        }, 30000); // 30 second delay
                    }
                }
                break;
            }
        }
    });
});

function handleMessage(ws, message) {
    switch (message.type) {
        case 'create_room':
            createRoom(ws, message);
            break;
        case 'join_room':
            joinRoom(ws, message);
            break;
        case 'toggle_ready':
            toggleReady(ws, message);
            break;
        case 'score_update':
            updateScore(ws, message);
            break;
        case 'player_death':
            playerDeath(ws, message);
            break;
        case 'position_update':
            handlePositionUpdate(ws, message);
            break;
        case 'collect_coin':
            handleCoinCollection(ws, message);
            break;
        case 'collect_powerup':
            handlePowerUpCollection(ws, message);
            break;
        case 'play_again':
            handlePlayAgain(ws, message);
            break;
        case 'get_leaderboard':
            sendLeaderboard(ws);
            break;
        case 'get_menu_leaderboard':
            sendMenuLeaderboard(ws);
            break;
        case 'submit_score':
            handleScoreSubmission(ws, message);
            break;
        case 'join_matchmaking':
            joinMatchmakingQueue(ws, message);
            break;
        case 'leave_matchmaking':
            leaveMatchmakingQueue(ws, message);
            break;
    }
}

function createRoom(ws, message) {
    const roomCode = generateUniqueRoomCode();
    const room = {
        code: roomCode,
        players: [{
            ws: ws,
            name: message.playerName,
            ready: false,
            score: 0,
            coins: 0,
            alive: true,
            id: 1,
            skin: message.skin || 'default',
            level: message.level || 1 // Use level from client
        }],
        gameStarted: false,
        seed: null,
        startTime: null
    };

    rooms.set(roomCode, room);
    console.log(`Room ${roomCode} created by ${message.playerName}. Total rooms: ${rooms.size}`);

    // Attach room and player info to the WebSocket connection
    ws.playerInfo = {
        room: room,
        name: message.playerName,
        id: 1
    };

    ws.send(JSON.stringify({
        type: 'room_created',
        roomCode: roomCode,
        players: room.players.map(p => ({ name: p.name, ready: p.ready, id: p.id, skin: p.skin, level: p.level }))
    }));
}

function joinRoom(ws, message) {
    console.log(`Player ${message.playerName} trying to join room ${message.roomCode}`);
    const room = rooms.get(message.roomCode);

    if (!room) {
        console.log(`Room ${message.roomCode} not found`);
        ws.send(JSON.stringify({
            type: 'error',
            message: 'Room not found'
        }));
        return;
    }

    if (room.players.length >= 2) {
        console.log(`Room ${message.roomCode} is full`);
        ws.send(JSON.stringify({
            type: 'error',
            message: 'The lobby is full and you cannot join'
        }));
        return;
    }

    if (room.gameStarted) {
        console.log(`Game already started in room ${message.roomCode}`);
        ws.send(JSON.stringify({
            type: 'error',
            message: 'Game already started'
        }));
        return;
    }

    room.players.push({
        ws: ws,
        name: message.playerName,
        ready: false,
        score: 0,
        coins: 0,
        alive: true,
        id: 2,
        skin: message.skin || 'default',
        level: message.level || 1 // Use level from client
    });

    console.log(`Player ${message.playerName} joined room ${message.roomCode}. Players: ${room.players.length}/2`);

    // Attach room and player info to the WebSocket connection
    ws.playerInfo = {
        room: room,
        name: message.playerName,
        id: 2
    };

    // Send success message to the joining player with room code
    ws.send(JSON.stringify({
        type: 'room_joined',
        roomCode: message.roomCode,
        players: room.players.map(p => ({ name: p.name, ready: p.ready, id: p.id, skin: p.skin, level: p.level }))
    }));

    // Notify both players about room state
    broadcastToRoom(room, {
        type: 'room_updated',
        players: room.players.map(p => ({ name: p.name, ready: p.ready, id: p.id, skin: p.skin, level: p.level }))
    });
}

function toggleReady(ws, message) {
    const room = findPlayerRoom(ws);
    if (!room) return;

    const player = room.players.find(p => p.ws === ws);
    if (!player) return;

    player.ready = !player.ready;

    broadcastToRoom(room, {
        type: 'room_updated',
        players: room.players.map(p => ({ name: p.name, ready: p.ready, skin: p.skin, level: p.level }))
    });

    // Check if both players are ready
    if (room.players.length === 2 && room.players.every(p => p.ready)) {
        startGame(room);
    }
}

function startGame(room) {
    room.gameStarted = true;
    room.gameEnded = false; // Reset game end flag
    room.seed = Math.floor(Math.random() * 1000000);
    
    // Verbeterde timing synchronisatie - use precise future timestamp
    const now = Date.now();
    room.startTime = now + 3100; // Iets meer tijd voor synchronisatie

    // Reset collected coins and power-ups tracker for new game
    room.collectedCoins = new Set();
    room.collectedPowerUps = new Set();

    // Reset player states
    room.players.forEach(player => {
        player.alive = true;
        player.coins = 0;
        player.score = 0;
    });

    broadcastToRoom(room, {
        type: 'game_starting',
        seed: room.seed,
        startTime: room.startTime
    });

    // Start countdown
    let countdown = 3;
    const countdownInterval = setInterval(() => {
        broadcastToRoom(room, {
            type: 'countdown',
            count: countdown
        });

        countdown--;

        if (countdown < 0) {
            clearInterval(countdownInterval);
            broadcastToRoom(room, {
                type: 'game_start'
            });
        }
    }, 1000);
}

function updateScore(ws, message) {
    const room = findPlayerRoom(ws);
    if (!room) return;

    const player = room.players.find(p => p.ws === ws);
    if (!player) return;

    // Score is now based on coins collected
    player.score = message.score;
    player.coins = message.score; // Keep coins in sync with score

    // Broadcast score to opponent
    const opponent = room.players.find(p => p.ws !== ws);
    if (opponent) {
        opponent.ws.send(JSON.stringify({
            type: 'opponent_score',
            score: player.score
        }));
    }
}

function playerDeath(ws, message) {
    const room = findPlayerRoom(ws);
    if (!room) return;

    const player = room.players.find(p => p.ws === ws);
    if (!player) return;

    // Prevent duplicate death messages
    if (!player.alive) {
        console.log(`Player ${player.name} already marked as dead, ignoring duplicate death message`);
        return;
    }

    player.alive = false;
    player.score = message.score || 0;

    // Update player level based on final score
    // Simple XP system: 100 XP per level. Score is XP.
    player.level = Math.floor(player.score / 100) + 1;

    // Notify opponent that this player died
    const opponent = room.players.find(p => p.ws !== ws);
    if (opponent) {
        opponent.ws.send(JSON.stringify({
            type: 'opponent_died',
            opponentLevel: player.level // Send updated level
        }));
    }

    // Prevent duplicate game end messages
    if (room.gameEnded) {
        console.log(`Game already ended in room ${room.code}, ignoring duplicate end game`);
        return;
    }

    // Check if both players are dead to end the game
    if (opponent && !opponent.alive) {
        // Both players died, determine winner by coins collected
        room.gameEnded = true;
        let winner = 'Draw';
        if (opponent.coins > player.coins) {
            winner = opponent.name;
        } else if (player.coins > opponent.coins) {
            winner = player.name;
        }

        broadcastToRoom(room, {
            type: 'game_end',
            winner: winner,
            scores: {
                [player.name]: player.coins,
                [opponent.name]: opponent.coins
            },
            playerLevels: { // Send player levels at game end
                [player.name]: player.level,
                [opponent.name]: opponent.level
            }
        });
    } else if (opponent && opponent.alive) {
        // Only this player died, opponent wins after a delay to see final scores
        setTimeout(() => {
            // Double check game hasn't ended yet
            if (!room.gameEnded) {
                room.gameEnded = true;
                broadcastToRoom(room, {
                    type: 'game_end',
                    winner: opponent.name,
                    scores: {
                        [player.name]: player.coins,
                        [opponent.name]: opponent.coins
                    },
                    playerLevels: { // Send player levels at game end
                        [player.name]: player.level,
                        [opponent.name]: opponent.level
                    }
                });
            }
        }, 2000);
    }
}

function findPlayerRoom(ws) {
    for (const room of rooms.values()) {
        if (room.players.some(p => p.ws === ws)) {
            return room;
        }
    }
    return null;
}

function handleCoinCollection(ws, message) {
    const room = findPlayerRoom(ws);
    if (!room) return;

    const player = room.players.find(p => p.ws === ws);
    if (!player) return;

    // Initialize coins if not set
    if (typeof player.coins !== 'number') player.coins = 0;

    // Initialize collected coins tracker for this room if not exists
    if (!room.collectedCoins) room.collectedCoins = new Set();
    if (!room.coinCollectionHistory) room.coinCollectionHistory = new Map();

    // Verbeterde deterministic coin ID met betere synchronisatie
    const gameTime = message.timestamp - room.startTime;
    const roundedGameTime = Math.floor(gameTime / 100) * 100; // Round to 100ms intervals
    const coinId = message.coinId || `${room.seed}_${roundedGameTime}_${Math.round(message.angle * 10000)}`;

    // Check if this coin was already collected by anyone FIRST
    if (room.collectedCoins.has(coinId)) {
        console.log(`Coin ${coinId} already collected globally, ignoring duplicate`);
        return;
    }

    // Additional validation with timestamp to prevent rapid duplicates
    const collectionKey = `${coinId}_${player.name}`;
    const now = Date.now();

    // Check for recent duplicate attempts (within 200ms for better synchronization)
    if (room.coinCollectionHistory.has(collectionKey)) {
        const lastCollection = room.coinCollectionHistory.get(collectionKey);
        if (now - lastCollection < 200) {
            console.log(`Ignoring rapid duplicate collection attempt: ${collectionKey}`);
            return;
        }
    }

    // Validate that the coin collection is legitimate based on player position
    const currentGameTime = now - room.startTime;
    const expectedCoins = Math.floor(currentGameTime / 4000) + 1; // One coin every 4 seconds
    
    // Don't allow collection if too many coins have been collected too quickly
    if (player.coins >= expectedCoins && currentGameTime > 5000) {
        console.log(`Player ${player.name} trying to collect coin too quickly, ignoring`);
        return;
    }

    // Mark this coin as collected immediately to prevent race conditions
    room.collectedCoins.add(coinId);
    room.coinCollectionHistory.set(collectionKey, now);

    // Clean up old history entries (keep only last 30)
    if (room.coinCollectionHistory.size > 30) {
        const entries = Array.from(room.coinCollectionHistory.entries());
        const recent = entries.slice(-15);
        room.coinCollectionHistory = new Map(recent);
    }

    // Increase player's coin count by exactly 1
    player.coins = player.coins + 1;
    player.score = player.coins; // Score is now equal to coins collected

    // Update player level based on collected coins (XP)
    player.level = Math.floor(player.score / 100) + 1;

    console.log(`Player ${player.name} collected coin ${coinId}. Total coins: ${player.coins}, Score: ${player.score}, Level: ${player.level}`);

    // Save coins to the player's individual wallet
    ws.send(JSON.stringify({
        type: 'update_wallet',
        playerName: player.name,
        coinsToAdd: 1
    }));

    // Broadcast coin collection to ALL players in the room with sequence number
    const sequenceNumber = (room.coinSequence || 0) + 1;
    room.coinSequence = sequenceNumber;

    broadcastToRoom(room, {
        type: 'coin_collected',
        angle: message.angle,
        collector: player.name,
        exactAngle: message.angle,
        coinId: coinId,
        timestamp: now,
        sequenceNumber: sequenceNumber,
        playerLevel: player.level
    });

    // Broadcast updated score to opponent
    const opponent = room.players.find(p => p.ws !== ws);
    if (opponent && opponent.ws.readyState === WebSocket.OPEN) {
        opponent.ws.send(JSON.stringify({
            type: 'opponent_score',
            score: player.coins,
            opponentLevel: player.level
        }));
    }
}

function handlePowerUpCollection(ws, message) {
    const room = findPlayerRoom(ws);
    if (!room) return;

    const player = room.players.find(p => p.ws === ws);
    if (!player) return;

    // Initialize collected power-ups tracker for this room if not exists
    if (!room.collectedPowerUps) room.collectedPowerUps = new Set();

    // Create a unique identifier for this power-up based on angle (rounded to prevent duplicates)
    const powerUpId = `${Math.round(message.angle * 100)}_${message.powerUpType}`;

    // Check if this power-up was already collected
    if (room.collectedPowerUps.has(powerUpId)) {
        console.log(`Power-up at angle ${message.angle} already collected, ignoring duplicate`);
        return;
    }

    // Mark this power-up as collected
    room.collectedPowerUps.add(powerUpId);

    console.log(`Player ${player.name} collected a ${message.powerUpType} power-up`);

    // Broadcast power-up collection to all players in the room
    broadcastToRoom(room, {
        type: 'powerup_collected',
        angle: message.angle,
        type: message.powerUpType,
        collector: player.name
    });
}

function handlePlayAgain(ws, message) {
    const room = findPlayerRoom(ws);
    if (!room) return;

    const player = room.players.find(p => p.ws === ws);
    if (!player) return;

    // Mark this player as wanting to play again
    player.playAgain = true;

    // Check if both players want to play again
    const allWantPlayAgain = room.players.every(p => p.playAgain);

    if (allWantPlayAgain && room.players.length === 2) {
        // Reset room state for new game
        room.gameStarted = false;
        room.seed = null;
        room.startTime = null;

        // Reset all players (but preserve level)
        room.players.forEach(p => {
            p.ready = false;
            p.score = 0;
            p.coins = 0;
            p.alive = true;
            p.playAgain = false;
            // Keep level - don't reset it between games
        });

        // Send both players back to lobby
        broadcastToRoom(room, {
            type: 'play_again_response',
            roomCode: room.code,
            players: room.players.map(p => ({ name: p.name, ready: p.ready, id: p.id, skin: p.skin, level: p.level }))
        });
    }
}

function sendLeaderboard(ws) {
    // Sort leaderboard by score (highest first) and send top 10
    const topScores = [...leaderboard]
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);

    console.log(`Sending leaderboard with ${topScores.length} entries`);

    ws.send(JSON.stringify({
        type: 'leaderboard_data',
        scores: topScores
    }));
}

function sendMenuLeaderboard(ws) {
    // Sort leaderboard by score (highest first) and send top 5 for menu display
    const topScores = [...leaderboard]
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);

    console.log(`Sending menu leaderboard with ${topScores.length} entries`);

    ws.send(JSON.stringify({
        type: 'menu_leaderboard_data',
        scores: topScores
    }));
}

function handleScoreSubmission(ws, message) {
    const { playerName, score } = message;

    if (!playerName || typeof score !== 'number' || score < 0) {
        console.log(`Invalid score submission: ${playerName} - ${score}`);
        return;
    }

    // Update player level based on score (XP)
    const playerLevel = Math.floor(score / 100) + 1;

    // Add score to leaderboard with timestamp and level
    leaderboard.push({
        playerName: playerName,
        score: score,
        level: playerLevel, // Include level in leaderboard entry
        timestamp: new Date().toISOString()
    });

    // Keep only last 1000 scores to prevent memory issues
    if (leaderboard.length > 1000) {
        leaderboard.splice(0, leaderboard.length - 1000);
    }

    console.log(`Score submitted: ${playerName} - ${score} (Level: ${playerLevel}). Total entries: ${leaderboard.length}`);

    // Send confirmation back to client
    ws.send(JSON.stringify({
        type: 'score_submitted',
        message: 'Score successfully submitted to leaderboard!',
        level: playerLevel // Send level back to client
    }));
}

// Function to handle position updates and broadcast to the room
function handlePositionUpdate(ws, message) {
    const room = findPlayerRoom(ws);
    if (!room) return;

    const player = room.players.find(p => p.ws === ws);
    if (!player) return;

    // Store last position to avoid sending duplicate updates
    const now = Date.now();
    if (!player.lastPosition) player.lastPosition = { angle: 0, timestamp: 0, sequenceNumber: 0 };

    const angleDiff = Math.abs(player.lastPosition.angle - message.angle);
    const timeDiff = now - player.lastPosition.timestamp;

    // Meer frequente updates voor betere synchronisatie
    if (angleDiff > 0.01 || timeDiff > 40) {
        const sequenceNumber = player.lastPosition.sequenceNumber + 1;
        player.lastPosition = { 
            angle: message.angle, 
            timestamp: now, 
            sequenceNumber: sequenceNumber,
            velocity: message.velocity || 0,
            direction: message.direction || 1
        };

        // Broadcast position with velocity and direction for prediction
        broadcastToRoom(room, {
            type: 'opponent_position',
            playerId: player.id,
            x: message.x,
            y: message.y,
            angle: message.angle,
            velocity: message.velocity || 0,
            direction: message.direction || 1,
            timestamp: message.timestamp, // Use client timestamp
            serverTimestamp: now,
            sequenceNumber: sequenceNumber,
            playerLevel: player.level,
            gameTime: message.gameTime
        }, ws); // Exclude the sender
    }
}

function joinMatchmakingQueue(ws, message) {
    const { playerName, skin, level } = message;
    
    // Check if player is already in queue
    const alreadyInQueue = matchmakingQueue.find(p => p.ws === ws);
    if (alreadyInQueue) {
        ws.send(JSON.stringify({
            type: 'matchmaking_error',
            message: 'Already in matchmaking queue'
        }));
        return;
    }

    // Add player to queue
    const queuePlayer = {
        ws: ws,
        name: playerName,
        skin: skin || 'default',
        level: level || 1,
        joinedAt: Date.now()
    };
    
    matchmakingQueue.push(queuePlayer);
    console.log(`${playerName} joined matchmaking queue. Queue length: ${matchmakingQueue.length}`);
    
    // Notify player they've joined the queue
    ws.send(JSON.stringify({
        type: 'matchmaking_joined',
        queuePosition: matchmakingQueue.length,
        message: `Looking for opponent... ${matchmakingQueue.length} player${matchmakingQueue.length === 1 ? '' : 's'} in queue`
    }));
    
    // Try to process matchmaking
    processMatchmaking();
    
    // Update all players in queue about their position
    matchmakingQueue.forEach((player, index) => {
        if (player.ws.readyState === WebSocket.OPEN) {
            player.ws.send(JSON.stringify({
                type: 'queue_update',
                queuePosition: index + 1,
                totalInQueue: matchmakingQueue.length
            }));
        }
    });
}

function leaveMatchmakingQueue(ws, message) {
    const queueIndex = matchmakingQueue.findIndex(p => p.ws === ws);
    if (queueIndex !== -1) {
        const player = matchmakingQueue[queueIndex];
        matchmakingQueue.splice(queueIndex, 1);
        console.log(`${player.name} left matchmaking queue. Queue length: ${matchmakingQueue.length}`);
        
        ws.send(JSON.stringify({
            type: 'matchmaking_left',
            message: 'Left matchmaking queue'
        }));
        
        // Update remaining players in queue about their new positions
        matchmakingQueue.forEach((player, index) => {
            if (player.ws.readyState === WebSocket.OPEN) {
                player.ws.send(JSON.stringify({
                    type: 'queue_update',
                    queuePosition: index + 1,
                    totalInQueue: matchmakingQueue.length
                }));
            }
        });
    }
}

function broadcastToRoom(room, message, senderWs = null) {
    room.players.forEach(player => {
        // Send to all players in the room, except the sender if senderWs is provided
        if (player.ws.readyState === WebSocket.OPEN && (senderWs === null || player.ws !== senderWs)) {
            player.ws.send(JSON.stringify(message));
        }
    });
}

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`WebSocket server attached (same port).`);
    console.log(`HTTP listening on http://0.0.0.0:${PORT}`);
    console.log(`Server ready for multiplayer connections`);
});