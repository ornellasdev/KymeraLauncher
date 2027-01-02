package br.com.ornsoft.kymera;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Notificação de mensagem nova, menção, ligação, pedido de amizade ou login à espera do Kymera Guard com o Kymera fechado. O Firebase só acorda o aplicativo. O texto vem
 * do servidor do Kymera, com a sessão, e não passa pelo Google.
 */
final class Avisos {

    static final String CANAL = "mensagens";
    static final String CANAL_DAS_LIGACOES = "ligacoes";
    static final String CANAL_DOS_PEDIDOS = "pedidos";
    static final String CANAL_DO_GUARD = "guard";

    private static final String SERVIDOR = "servidor";
    private static final String[] FIREBASE = { "projeto", "remetente", "app", "chave" };
    /** Antes do número da última mensagem já mostrada de cada conversa. */
    private static final String MOSTRADA = "mostrada:";
    /** Antes do número da última menção já mostrada de cada canal. */
    private static final String MENCIONADA = "mencao:";
    /** Antes da hora do último aviso de cada pessoa que pediu amizade. */
    private static final String PEDIDO = "pedido:";
    /** Um pedido sem resposta não toca de novo no mesmo dia, nem se a pessoa cancelar e pedir outra vez. */
    private static final long DESCANSO_MS = 24 * 60 * 60_000;
    private static final int NOTIFICACAO = 2;
    private static final int LIGACAO = 4;
    private static final int AMIZADE = 7;
    private static final int ENTRADA = 8;
    private static final int MENCAO = 9;
    /** Depois disso, o login não espera mais. */
    private static final long ENTRADA_MS = 10 * 60_000;
    /** Quem liga desiste depois de 45 segundos. */
    private static final long TOQUE_MS = 40_000;

    private final Context contexto;
    private final SharedPreferences preferencias;

    Avisos(Context contexto) {
        this.contexto = contexto;
        preferencias = contexto.getSharedPreferences("avisos", Context.MODE_PRIVATE);
    }

    /** O Firebase pode acordar o aplicativo sem nenhuma tela, então isto roda sempre que ele começa. */
    void iniciar() {
        if (preferencias.getString(FIREBASE[0], null) == null || !FirebaseApp.getApps(contexto).isEmpty()) return;
        FirebaseOptions dados = new FirebaseOptions.Builder()
            .setProjectId(preferencias.getString("projeto", ""))
            .setGcmSenderId(preferencias.getString("remetente", ""))
            .setApplicationId(preferencias.getString("app", ""))
            .setApiKey(preferencias.getString("chave", ""))
            .build();
        FirebaseApp.initializeApp(contexto, dados);
    }

    /** Registra este celular. O número dele chega em `AvisosService.onRegistered`. */
    void ligar(String servidor, JSONObject firebase) throws JSONException {
        SharedPreferences.Editor novas = preferencias.edit().putString(SERVIDOR, servidor);
        for (String campo : FIREBASE) novas.putString(campo, firebase.getString(campo));
        novas.apply();
        NotificationChannel canal = new NotificationChannel(
            CANAL,
            Idioma.texto(contexto, R.string.canal_das_mensagens),
            NotificationManager.IMPORTANCE_HIGH
        );
        contexto.getSystemService(NotificationManager.class).createNotificationChannel(canal);
        iniciar();
        FirebaseMessaging.getInstance()
            .register()
            .addOnFailureListener((erro) -> Log.w("Kymera", "Registro no Firebase", erro));
    }

    /** Ao sair da conta. O servidor esquece o celular quando o Firebase diz que ele não existe mais. */
    void desligar() {
        limpar();
        if (!FirebaseApp.getApps(contexto).isEmpty()) {
            FirebaseMessaging.getInstance()
                .unregister()
                .addOnFailureListener((erro) -> Log.w("Kymera", "Saída do Firebase", erro));
        }
        preferencias.edit().clear().apply();
    }

    boolean permitidos() {
        NotificationManagerCompat notificacoes = NotificationManagerCompat.from(contexto);
        if (!notificacoes.areNotificationsEnabled()) return false;
        NotificationChannel canal = notificacoes.getNotificationChannel(CANAL);
        return canal == null || canal.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    /** Quem abriu o Kymera já vê as mensagens nele. */
    void limpar() {
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        for (var notificacao : notificacoes.getActiveNotifications()) {
            int id = notificacao.getId();
            if (id == NOTIFICACAO || id == LIGACAO || id == AMIZADE || id == ENTRADA || id == MENCAO) notificacoes.cancel(notificacao.getTag(), id);
        }
    }

    void registrar(String fid) {
        try {
            pedir("PUT", "/eu/aparelho", new JSONObject().put("fid", fid));
        } catch (IOException | JSONException erro) {
            // A próxima abertura do Kymera registra de novo.
            Log.w("Kymera", "Registro do celular", erro);
        }
    }

    /** Busca as conversas e mostra as que têm algo ainda não mostrado. */
    void buscar() {
        try {
            JSONObject resposta = pedir("GET", "/eu/conversas", null);
            if (resposta != null) mostrar(resposta.getJSONArray("conversas"));
        } catch (IOException | JSONException erro) {
            // A mensagem continua no servidor e aparece quando a pessoa abrir o Kymera.
            Log.w("Kymera", "Mensagem nova", erro);
        }
    }

    /** Alguém chamou a pessoa em um canal. */
    void buscarMencoes() {
        try {
            JSONObject resposta = pedir("GET", "/eu/mencoes", null);
            if (resposta != null) mostrarMencoes(resposta.getJSONArray("mencoes"));
        } catch (IOException | JSONException erro) {
            // A menção continua no canal e aparece quando a pessoa abrir o Kymera.
            Log.w("Kymera", "Menção", erro);
        }
    }

    /** Um amigo está ligando. */
    void buscarChamadas() {
        try {
            JSONObject resposta = pedir("GET", "/eu/servidores", null);
            if (resposta != null) tocar(resposta.getString("eu"), resposta.getJSONArray("chamadas"));
        } catch (IOException | JSONException erro) {
            Log.w("Kymera", "Ligação", erro);
        }
    }

    /** Alguém pediu amizade. */
    void buscarPedidos() {
        try {
            JSONObject resposta = pedir("GET", "/eu/amigos", null);
            if (resposta != null) mostrarPedidos(resposta.getJSONArray("recebidos"));
        } catch (IOException | JSONException erro) {
            // O pedido continua no servidor e aparece quando a pessoa abrir o Kymera.
            Log.w("Kymera", "Pedido de amizade", erro);
        }
    }

    /** Alguém está entrando na conta, e este celular é o Kymera Guard dela. */
    void buscarEntradas() {
        if (Cofre.doGuard(contexto).vazio()) return;
        try {
            String guardado = Cofre.doGuard(contexto).ler();
            if (guardado == null) return;
            JSONArray chaves = new JSONObject(guardado).optJSONArray("chaves");
            if (chaves == null || chaves.length() == 0) {
                mostrarEntradas(new JSONArray());
                return;
            }
            JSONObject resposta = pedir("GET", "/eu/duas-etapas/pedidos", null);
            if (resposta == null) return;
            String guard = resposta.isNull("guard") ? null : resposta.optString("guard", null);
            mostrarEntradas(temChave(chaves, guard) ? resposta.getJSONArray("pedidos") : new JSONArray());
        } catch (IOException | JSONException erro) {
            // O pedido aparece quando a pessoa abrir o Kymera, e o código funciona sem ele.
            Log.w("Kymera", "Kymera Guard", erro);
        }
    }

    static boolean temChave(JSONArray chaves, String guard) throws JSONException {
        if (chaves == null || guard == null || guard.isEmpty()) return false;
        for (int i = 0; i < chaves.length(); i++) {
            if (guard.equals(chaves.getJSONObject(i).optString("id"))) return true;
        }
        return false;
    }

    void recusar(String amigo) {
        contexto.getSystemService(NotificationManager.class).cancel(amigo, LIGACAO);
        try {
            pedir("POST", "/eu/voz/recusar", new JSONObject().put("amigo", amigo));
        } catch (IOException | JSONException erro) {
            // Quem ligou desiste sozinho depois de 45 segundos.
            Log.w("Kymera", "Recusar", erro);
        }
    }

    /** Falso se a partida foi cancelada ou a pessoa desistiu em outro aparelho. Sem internet, vale o que já se sabia. */
    boolean vaiAPartida(String codigo) {
        try {
            JSONObject resposta = pedir("GET", "/eu/partidas/" + codigo, null);
            return resposta != null && resposta.getJSONObject("partida").getBoolean("vai");
        } catch (Servidor.NaoExiste | Servidor.SessaoVencida erro) {
            return false;
        } catch (IOException | JSONException erro) {
            Log.w("Kymera", "Partida", erro);
            return true;
        }
    }

    void tocar(String eu, JSONArray chamadas) throws JSONException {
        for (int i = 0; i < chamadas.length(); i++) {
            JSONObject chamada = chamadas.getJSONObject(i);
            String amigo = chamada.getString("amigo");
            JSONArray pessoas = chamada.getJSONArray("pessoas");
            String nome = null;
            boolean atendida = false;
            for (int p = 0; p < pessoas.length(); p++) {
                JSONObject pessoa = pessoas.getJSONObject(p);
                if (pessoa.getString("id").equals(amigo)) nome = pessoa.getString("nome");
                if (pessoa.getString("id").equals(eu)) atendida = true;
            }
            if (nome == null || atendida) continue;
            android.app.Notification ligacao = ligacao(amigo, nome);
            // O toque se repete até a pessoa responder.
            ligacao.flags |= android.app.Notification.FLAG_INSISTENT;
            contexto.getSystemService(NotificationManager.class).notify(amigo, LIGACAO, ligacao);
        }
    }

    private android.app.Notification ligacao(String amigo, String nome) {
        NotificationChannel canal = new NotificationChannel(
            CANAL_DAS_LIGACOES,
            Idioma.texto(contexto, R.string.canal_das_ligacoes),
            NotificationManager.IMPORTANCE_HIGH
        );
        canal.enableVibration(true);
        canal.setSound(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build()
        );
        contexto.getSystemService(NotificationManager.class).createNotificationChannel(canal);
        PendingIntent recusar = PendingIntent.getBroadcast(
            contexto,
            amigo.hashCode(),
            new Intent(contexto, RecusarReceiver.class).putExtra(RecusarReceiver.AMIGO, amigo),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        return new NotificationCompat.Builder(contexto, CANAL_DAS_LIGACOES)
            .setSmallIcon(R.drawable.logo)
            .setContentTitle(nome)
            .setContentText(Idioma.texto(contexto, R.string.esta_ligando))
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setContentIntent(abrirConversa(amigo, false))
            .addAction(0, Idioma.texto(contexto, R.string.recusar), recusar)
            .addAction(0, Idioma.texto(contexto, R.string.atender), abrirConversa(amigo, true))
            .setTimeoutAfter(TOQUE_MS)
            .setAutoCancel(true)
            .build();
    }

    /** A tela recebe este endereço em `appUrlOpen`, como a volta do login. */
    private PendingIntent abrirConversa(String amigo, boolean atender) {
        Uri.Builder lugar = Uri.parse("br.com.ornsoft.kymera:/conversa").buildUpon().appendQueryParameter("amigo", amigo);
        if (atender) lugar.appendQueryParameter("atender", "1");
        return PendingIntent.getActivity(
            contexto,
            0,
            new Intent(Intent.ACTION_VIEW, lugar.build(), contexto, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE
        );
    }

    /** `null` para quem não está em uma conta. */
    private JSONObject pedir(String metodo, String caminho, JSONObject corpo) throws IOException, JSONException {
        String sessao = new Cofre(contexto).ler();
        String servidor = preferencias.getString(SERVIDOR, null);
        if (sessao == null || servidor == null) return null;
        return Servidor.pedir(servidor, sessao, metodo, caminho, corpo);
    }

    void mostrar(JSONArray conversas) throws JSONException {
        if (!permitidos()) return;
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        SharedPreferences.Editor mostradas = preferencias.edit();
        for (int i = 0; i < conversas.length(); i++) {
            JSONObject conversa = conversas.getJSONObject(i);
            String amigo = conversa.getString("amigo");
            JSONObject ultima = conversa.getJSONObject("ultima");
            // Lida em outro aparelho.
            if (conversa.getInt("novas") == 0) {
                notificacoes.cancel(amigo, NOTIFICACAO);
                continue;
            }
            long id = ultima.getLong("id");
            if (ultima.getBoolean("minha") || id <= preferencias.getLong(MOSTRADA + amigo, 0)) continue;
            mostradas.putLong(MOSTRADA + amigo, id);
            notificacoes.notify(amigo, NOTIFICACAO, notificacao(conversa, amigo, resumir(contexto, ultima)));
        }
        mostradas.apply();
    }

    /** Uma notificação por canal, com a menção mais nova. Elas vêm da mais antiga para a mais nova. */
    void mostrarMencoes(JSONArray mencoes) throws JSONException {
        if (!permitidos()) return;
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        Map<String, JSONObject> ultimas = new HashMap<>();
        Map<String, Integer> quantas = new HashMap<>();
        for (int i = 0; i < mencoes.length(); i++) {
            JSONObject mencao = mencoes.getJSONObject(i);
            String canal = mencao.getString("canal");
            ultimas.put(canal, mencao);
            quantas.merge(canal, 1, Integer::sum);
        }
        // Lidas em outro aparelho.
        for (var aberta : notificacoes.getActiveNotifications()) {
            if (aberta.getId() == MENCAO && !ultimas.containsKey(aberta.getTag())) notificacoes.cancel(aberta.getTag(), MENCAO);
        }
        SharedPreferences.Editor mostradas = preferencias.edit();
        for (var entrada : ultimas.entrySet()) {
            String canal = entrada.getKey();
            JSONObject mencao = entrada.getValue();
            long id = mencao.getLong("id");
            if (id <= preferencias.getLong(MENCIONADA + canal, 0)) continue;
            mostradas.putLong(MENCIONADA + canal, id);
            notificacoes.notify(canal, MENCAO, mencao(mencao, canal, quantas.get(canal)));
        }
        mostradas.apply();
    }

    private android.app.Notification mencao(JSONObject mencao, String canal, int quantas) throws JSONException {
        String texto = resumir(contexto, mencao);
        Uri lugar = Uri.parse("br.com.ornsoft.kymera:/canal")
            .buildUpon()
            .appendQueryParameter("servidor", mencao.getString("servidor"))
            .appendQueryParameter("canal", canal)
            .build();
        Intent abrir = new Intent(Intent.ACTION_VIEW, lugar, contexto, MainActivity.class);
        return new NotificationCompat.Builder(contexto, CANAL)
            .setSmallIcon(R.drawable.logo)
            .setContentTitle(Idioma.texto(contexto, R.string.mencao, mencao.getString("nome"), mencao.getString("nomeDoCanal")))
            .setContentText(texto)
            .setSubText(mencao.getString("nomeDoServidor"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setNumber(quantas)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(PendingIntent.getActivity(contexto, 0, abrir, PendingIntent.FLAG_IMMUTABLE))
            .setAutoCancel(true)
            .build();
    }

    void mostrarPedidos(JSONArray recebidos) throws JSONException {
        if (!NotificationManagerCompat.from(contexto).areNotificationsEnabled()) return;
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        notificacoes.createNotificationChannel(
            new NotificationChannel(
                CANAL_DOS_PEDIDOS,
                Idioma.texto(contexto, R.string.canal_dos_pedidos),
                NotificationManager.IMPORTANCE_HIGH
            )
        );
        long agora = System.currentTimeMillis();
        SharedPreferences.Editor mostrados = preferencias.edit();
        for (int i = 0; i < recebidos.length(); i++) {
            JSONObject pessoa = recebidos.getJSONObject(i);
            String id = pessoa.getString("id");
            boolean naTela = false;
            for (var aberta : notificacoes.getActiveNotifications()) {
                if (aberta.getId() == AMIZADE && id.equals(aberta.getTag())) naTela = true;
            }
            if (naTela || agora - preferencias.getLong(PEDIDO + id, 0) < DESCANSO_MS) continue;
            mostrados.putLong(PEDIDO + id, agora);
            notificacoes.notify(id, AMIZADE, pedido(pessoa.getString("nome")));
        }
        mostrados.apply();
    }

    private android.app.Notification pedido(String nome) {
        Intent amigos = new Intent(Intent.ACTION_VIEW, Uri.parse("br.com.ornsoft.kymera:/amigos"), contexto, MainActivity.class);
        return new NotificationCompat.Builder(contexto, CANAL_DOS_PEDIDOS)
            .setSmallIcon(R.drawable.logo)
            .setContentTitle(Idioma.texto(contexto, R.string.pedido_de_amizade))
            .setContentText(Idioma.texto(contexto, R.string.quer_ser_amigo, nome))
            .setCategory(NotificationCompat.CATEGORY_SOCIAL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(PendingIntent.getActivity(contexto, 0, amigos, PendingIntent.FLAG_IMMUTABLE))
            .setAutoCancel(true)
            .build();
    }

    /** Uma notificação só, porque a tela mostra todos. */
    void mostrarEntradas(JSONArray pedidos) throws JSONException {
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        if (pedidos.length() == 0) {
            notificacoes.cancel(ENTRADA);
            return;
        }
        notificacoes.createNotificationChannel(
            new NotificationChannel(CANAL_DO_GUARD, Idioma.texto(contexto, R.string.canal_do_guard), NotificationManager.IMPORTANCE_HIGH)
        );
        String de = pedidos.getJSONObject(0).optString("de");
        int texto = de.equals("computador") ? R.string.entrada_do_computador : de.equals("celular") ? R.string.entrada_do_celular : R.string.entrada;
        Intent guard = new Intent(Intent.ACTION_VIEW, Uri.parse("br.com.ornsoft.kymera:/guard"), contexto, MainActivity.class);
        notificacoes.notify(
            ENTRADA,
            new NotificationCompat.Builder(contexto, CANAL_DO_GUARD)
                .setSmallIcon(R.drawable.logo)
                .setContentTitle("Kymera Guard")
                .setContentText(Idioma.texto(contexto, texto))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(PendingIntent.getActivity(contexto, 0, guard, PendingIntent.FLAG_IMMUTABLE))
                .setTimeoutAfter(ENTRADA_MS)
                .setAutoCancel(true)
                .build()
        );
    }

    /** O texto sem as marcas de negrito, título e outras, e sem contar os spoilers. A interface faz o mesmo em formatacao.ts. */
    static String semFormatacao(String texto) {
        texto = semMarca(texto, "||", "▮▮▮")
            .replaceAll("(?m)^(?:#{1,3}|-#|>{1,3}) +(?=\\S)", "")
            .replaceAll("```(?:[\\w+#.-]*\n)?", "");
        for (String marca : new String[] { "***", "**", "*", "~~", "__", "_", "`" }) texto = semMarca(texto, marca, null);
        return texto;
    }

    /**
     * Tira cada par da marca. Sem `noLugar`, fica o que estava dentro. É um laço, e não uma expressão regular, para uma
     * mensagem feita de propósito não gastar o processador.
     */
    private static String semMarca(String texto, String marca, String noLugar) {
        StringBuilder pronto = new StringBuilder();
        int i = 0;
        while (true) {
            int abre = texto.indexOf(marca, i);
            int dentro = abre + marca.length();
            int fecha = abre < 0 ? -1 : texto.indexOf(marca, dentro + 1);
            if (fecha < 0) return pronto.append(texto, i, texto.length()).toString();
            int depois = fecha + marca.length();
            boolean solta = noLugar == null && (Character.isWhitespace(texto.charAt(dentro)) || Character.isWhitespace(texto.charAt(fecha - 1)));
            // Em nome_de_arquivo, o _ faz parte da palavra, e com \ antes ele é só um _.
            if (marca.equals("_")) {
                solta |= abre > 0 && (texto.charAt(abre - 1) == '\\' || Character.isLetterOrDigit(texto.charAt(abre - 1)));
                solta |= depois < texto.length() && Character.isLetterOrDigit(texto.charAt(depois));
            }
            if (solta) {
                pronto.append(texto, i, dentro);
                i = dentro;
            } else {
                pronto.append(texto, i, abre).append(noLugar == null ? texto.substring(dentro, fecha) : noLugar);
                i = depois;
            }
        }
    }

    /** Uma mensagem pode ter só uma imagem ou um GIF. */
    static String resumir(Context contexto, JSONObject mensagem) throws JSONException {
        String texto = mensagem.getString("texto");
        if (!texto.isEmpty()) return semFormatacao(texto);
        return mensagem.optString("anexo").equals("gif") ? "GIF" : Idioma.texto(contexto, R.string.imagem);
    }

    private android.app.Notification notificacao(JSONObject conversa, String amigo, String texto) throws JSONException {
        return new NotificationCompat.Builder(contexto, CANAL)
            .setSmallIcon(R.drawable.logo)
            .setContentTitle(conversa.getString("nome"))
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setNumber(conversa.getInt("novas"))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(abrirConversa(amigo, false))
            .setAutoCancel(true)
            .build();
    }
}
