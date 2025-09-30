# Overview

ASTROVO is a browser-based arcade game featuring both singleplayer and real-time multiplayer modes. The game is a one-finger survival arcade where players navigate obstacles, collect coins and power-ups. The multiplayer mode supports 1v1 competitive matches with synchronized gameplay using identical environments for fair competition.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Pure HTML5/Canvas**: Game uses vanilla JavaScript with HTML5 Canvas for rendering
- **Mobile-First Design**: Responsive design optimized for touch devices with viewport meta tags
- **PWA Support**: Progressive Web App capabilities with manifest files and service workers
- **Multiple Game Modes**: Separate HTML files for different game variants (index.html, circle_runner.html, multiplayer.html)

## Backend Architecture
- **Node.js/Express Server**: Lightweight web server serving static files and handling WebSocket connections
- **WebSocket Real-time Communication**: Uses 'ws' library for real-time multiplayer functionality
- **In-Memory State Management**: Game rooms, player data, and leaderboards stored in memory (no persistent database)
- **Room-Based Multiplayer**: Players create/join rooms with unique codes for matchmaking

## Game Synchronization
- **Deterministic Gameplay**: Uses shared random seeds to ensure identical obstacle/coin patterns for both players
- **Synchronized Start Times**: Coordinated countdown and game start timing across clients
- **Client-Side Game Logic**: Game simulation runs on each client with server coordination for multiplayer state

## Matchmaking System
- **Manual Room Creation**: Players can create rooms with generated join codes
- **Automatic Matchmaking Queue**: Queue system for automatic player pairing
- **Ready State Management**: Lobby system requiring both players to be ready before match start

# External Dependencies

## Core Dependencies
- **Express.js (^4.21.2)**: Web server framework for serving static files and handling HTTP requests
- **WebSocket (ws ^8.18.3)**: WebSocket server implementation for real-time multiplayer communication

## Frontend Assets
- **Google Fonts**: Montserrat font family loaded from Google Fonts CDN
- **HTML5 Canvas API**: Browser-native 2D rendering context for game graphics
- **Web Audio API**: Browser-native audio capabilities for game sounds

## Deployment Requirements
- **Node.js >= 18**: Runtime environment requirement
- **Static File Serving**: All game assets served from /public directory
- **WebSocket Support**: Server must support WebSocket upgrades for multiplayer functionality

## Browser APIs Used
- **Service Worker API**: For PWA offline caching capabilities
- **Web App Manifest**: For installable web app functionality
- **Touch Events**: Mobile touch input handling
- **localStorage**: Client-side data persistence for game progress