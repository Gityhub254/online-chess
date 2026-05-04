const express = require('express');
const http = require('http');
const path = require('path');
const socketio = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketio(server);

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

/* ===== GAME STATE ===== */

const initialBoard = [
  ["♜","♞","♝","♛","♚","♝","♞","♜"],
  ["♟","♟","♟","♟","♟","♟","♟","♟"],
  ["","","","","","","",""],
  ["","","","","","","",""],
  ["","","","","","","",""],
  ["","","","","","","",""],
  ["♙","♙","♙","♙","♙","♙","♙","♙"],
  ["♖","♘","♗","♕","♔","♗","♘","♖"]
];

let board = JSON.parse(JSON.stringify(initialBoard));
let turn = "white";
let gameOver = false;

let history = [];
let restartVotes = { white:false, black:false };

/* ===== HELPERS ===== */

const isWhite = p => "♙♖♘♗♕♔".includes(p);
const isBlack = p => "♟♜♞♝♛♚".includes(p);

const cloneBoard = b => b.map(r => [...r]);

function resetGame(){
  board = cloneBoard(initialBoard);
  turn = "white";
  gameOver = false;
  history = [];
  restartVotes = { white:false, black:false };
}

function inBounds(r,c){ return r>=0 && r<8 && c>=0 && c<8; }

function valid(piece,b,f,t){
  if(!inBounds(t.r,t.c)) return false;

  const target = b[t.r][t.c];
  if(target){
    if(isWhite(piece)&&isWhite(target)) return false;
    if(isBlack(piece)&&isBlack(target)) return false;
  }

  const dr = t.r - f.r;
  const dc = t.c - f.c;

  switch(piece){

    case "♙":
    case "♟":{
      const dir = isWhite(piece)?-1:1;
      const start = isWhite(piece)?6:1;

      if(dc===0){
        if(b[t.r][t.c]!="") return false;
        if(dr===dir) return true;
        if(f.r===start && dr===2*dir) return true;
      }

      if(Math.abs(dc)===1 && dr===dir){
        return b[t.r][t.c]!="";
      }

      return false;
    }

    case "♘":
    case "♞":
      return (Math.abs(dr)===2 && Math.abs(dc)===1) ||
             (Math.abs(dr)===1 && Math.abs(dc)===2);

    case "♖":
    case "♜":
    case "♗":
    case "♝":
    case "♕":
    case "♛":{
      let stepR = Math.sign(dr);
      let stepC = Math.sign(dc);

      if(piece==="♖"||piece==="♜"){
        if(dr!==0 && dc!==0) return false;
      }

      if(piece==="♗"||piece==="♝"){
        if(Math.abs(dr)!==Math.abs(dc)) return false;
      }

      if(piece==="♕"||piece==="♛"){
        if(!(dr===0||dc===0||Math.abs(dr)===Math.abs(dc))) return false;
      }

      let r=f.r+stepR,c=f.c+stepC;
      while(r!==t.r || c!==t.c){
        if(b[r][c]!="") return false;
        r+=stepR; c+=stepC;
      }
      return true;
    }

    case "♔":
    case "♚":
      return Math.abs(dr)<=1 && Math.abs(dc)<=1;
  }

  return false;
}

function findKing(b,white){
  const k = white ? "♔":"♚";
  for(let r=0;r<8;r++){
    for(let c=0;c<8;c++){
      if(b[r][c]===k) return {r,c};
    }
  }
}

function kingInCheck(b,white){
  const king = findKing(b,white);

  for(let r=0;r<8;r++){
    for(let c=0;c<8;c++){
      const p = b[r][c];
      if(!p) continue;

      if(white && isBlack(p)){
        if(valid(p,b,{r,c},king)) return true;
      }
      if(!white && isWhite(p)){
        if(valid(p,b,{r,c},king)) return true;
      }
    }
  }
  return false;
}

function hasAnyMove(white){
  for(let r=0;r<8;r++){
    for(let c=0;c<8;c++){
      const piece = board[r][c];
      if(!piece) continue;

      if(white && !isWhite(piece)) continue;
      if(!white && !isBlack(piece)) continue;

      for(let r2=0;r2<8;r2++){
        for(let c2=0;c2<8;c2++){
          const temp = cloneBoard(board);

          if(!valid(piece,temp,{r,c},{r:r2,c:c2})) continue;

          temp[r2][c2]=piece;
          temp[r][c]="";

          if(!kingInCheck(temp,white)) return true;
        }
      }
    }
  }
  return false;
}

/* ===== SOCKET ===== */

io.on('connection',(socket)=>{

  socket.emit("board",board);
  socket.emit("turn",turn);

  socket.on("move",({from,to})=>{
    if(gameOver) return;

    const piece = board[from.r][from.c];
    if(!piece) return;

    if(turn==="white" && !isWhite(piece)) return;
    if(turn==="black" && !isBlack(piece)) return;

    if(!valid(piece,board,from,to)) return;

    const temp = cloneBoard(board);
    temp[to.r][to.c]=piece;
    temp[from.r][from.c]="";

    if(kingInCheck(temp,isWhite(piece))) return;

    history.push({ board: cloneBoard(board), turn });

    board = temp;
    const opponent = turn==="white"?"black":"white";

    if(kingInCheck(board,opponent)){
      if(!hasAnyMove(opponent)){
        gameOver=true;
        io.emit("gameOver",turn+" wins by checkmate");

        restartVotes={white:false,black:false};
        io.emit("autoRestartRequest");
      } else {
        io.emit("status",opponent+" is in check");
      }
    }

    turn=opponent;

    io.emit("board",board);
    io.emit("turn",turn);
  });

});

server.listen(process.env.PORT || 3000,()=>{
  console.log("Server running");
});