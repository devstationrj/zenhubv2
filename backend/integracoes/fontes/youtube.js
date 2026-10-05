// YouTube — visualizacoes, inscritos e numero de videos do canal.
//
// Precisa de YOUTUBE_API_KEY e YOUTUBE_CHANNEL_ID no .env (o ID, o @ ou o
// endereco do canal: ver filtroDoCanal em ../youtube_canal.js).
// A chave sai do Google Cloud Console com a YouTube Data API v3 habilitada.

import { pedirJson } from "../http.js";
import { inteiro } from "../valores.js";
import { filtroDoCanal } from "../youtube_canal.js";

const API = "https://www.googleapis.com/youtube/v3";

export const youtube = {
  chave: "youtube",
  variaveis: ["YOUTUBE_API_KEY", "YOUTUBE_CHANNEL_ID"],

  async buscar(_periodo, env) {
    const parametros = new URLSearchParams({
      part: "statistics",
      ...filtroDoCanal(env.YOUTUBE_CHANNEL_ID),
      key: env.YOUTUBE_API_KEY,
    });
    const corpo = await pedirJson(`${API}/channels?${parametros}`);

    const item = (corpo.items ?? [])[0];
    if (!item) return null;

    const e = item.statistics ?? {};
    return {
      alcance: inteiro(e.viewCount, "viewCount"),
      inscritos: inteiro(e.subscriberCount, "subscriberCount"),
      videos: inteiro(e.videoCount, "videoCount"),
    };
  },
};
