package com.letsngoffice.devanira.capture;
import android.app.Activity;
import android.content.*;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.net.URL;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import static android.graphics.Color.parseColor;

/** Lightweight SDK-only workspace client for systems without the Flutter plugins. */
public final class Workspace extends Activity {
 private final ExecutorService queue=Executors.newSingleThreadExecutor();
 private final Handler ui=new Handler(Looper.getMainLooper());
 private final List<Button> controls=new ArrayList<>();
 private EditText host,token,draft;
 private TextView message;
 private LinearLayout records;
 private SharedPreferences prefs;
 private int ink,muted,primary,onPrimary;
 private boolean id;
 private String artifact;
 private String t(String en,String in){return id?in:en;}
 private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
 private TextView text(String s,int size){
  TextView x=new TextView(this);x.setText(s);x.setTextColor(ink);x.setTextSize(size);x.setPadding(0,dp(9),0,dp(9));return x;
 }
 private Button button(String s,View.OnClickListener listener){
  Button x=new Button(this);x.setText(s);x.setAllCaps(false);x.setTextSize(16);x.setMinHeight(dp(50));
  x.setBackgroundTintList(android.content.res.ColorStateList.valueOf(primary));x.setTextColor(onPrimary);x.setOnClickListener(listener);return x;
 }
 private EditText input(String hint){
  EditText x=new EditText(this);x.setTextColor(ink);x.setHintTextColor(muted);x.setHint(hint);x.setSingleLine(true);x.setMinHeight(dp(52));return x;
 }
 @Override protected void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  prefs=getSharedPreferences("workspace",MODE_PRIVATE);id=Locale.getDefault().getLanguage().equals("id");
  boolean dark=(getResources().getConfiguration().uiMode&48)==32;
  ink=parseColor(dark?"#F7F6F2":"#111512");muted=parseColor(dark?"#A9B0AA":"#656B66");
  primary=parseColor(dark?"#9CC3B0":"#194638");onPrimary=parseColor(dark?"#111512":"#FFFFFF");
  ScrollView scroll=new ScrollView(this);scroll.setBackgroundColor(parseColor(dark?"#111512":"#F7F6F2"));
  LinearLayout body=new LinearLayout(this);body.setOrientation(LinearLayout.VERTICAL);
  scroll.addView(body);setContentView(scroll);
  scroll.setOnApplyWindowInsetsListener((v,i)->{int x=Math.max(dp(20),(v.getWidth()-dp(620))/2);v.setPadding(x+i.getSystemWindowInsetLeft(),dp(16)+i.getSystemWindowInsetTop(),x+i.getSystemWindowInsetRight(),dp(16)+i.getSystemWindowInsetBottom());return i;});
  if(!dark)scroll.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  ImageView image=new ImageView(this);image.setImageResource(R.drawable.fox);body.addView(image,-1,dp(96));
  TextView title=text("Devanira",30);title.setTypeface(Typeface.SERIF);title.setGravity(Gravity.CENTER);body.addView(title);
  body.addView(text(t("Private workspace","Ruang kerja pribadi"),19));
  host=input("https://devanira.kilatin.store");host.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);host.setText(prefs.getString("host",""));body.addView(host);
  token=input(t("Workspace key · session only","Kunci ruang kerja · sesi ini"));token.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  token.setSaveEnabled(false);token.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);body.addView(token);
  body.addView(text(t("Use only a server you trust. Drafts stay on this device until submitted.","Gunakan server tepercaya. Draf tetap di perangkat sampai dikirim."),14));
  draft=input(t("Describe your task","Tulis tugas Anda"));draft.setSingleLine(false);draft.setMinLines(3);draft.setMaxLines(10);draft.setGravity(Gravity.TOP);draft.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(8000)});
  draft.setText(prefs.getString("draft",""));body.addView(draft);
  Button sample=button(t("Try a checklist","Contoh daftar tugas"),v->draft.setText(t("Checklist: Camera, Passport, Tickets","Daftar tugas: Kamera, Paspor, Tiket")));
  sample.setTextColor(primary);sample.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0));body.addView(sample);
  controls.add(sample);
  Button send=button(t("Start task","Mulai tugas"),v->submit());controls.add(send);body.addView(send);
  Button refresh=button(t("Refresh tasks","Muat ulang tugas"),v->perform((server,key)->showList(new JSONArray(fetch(server,key,"tasks",null)))));controls.add(refresh);body.addView(refresh);
  message=text("",15);message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);body.addView(message);
  records=new LinearLayout(this);records.setOrientation(LinearLayout.VERTICAL);body.addView(records);
  host.addTextChangedListener(new android.text.TextWatcher(){
   public void beforeTextChanged(CharSequence s,int start,int count,int after){}
   public void onTextChanged(CharSequence s,int start,int before,int count){}
   public void afterTextChanged(android.text.Editable text){
    token.setText("");records.removeAllViews();message.setText("");artifact=null;
   }
  });
  body.addView(button(t("Local checklist export","Ekspor daftar lokal"),v->startActivity(new Intent(this,Capture.class).setAction(Intent.ACTION_SEND).putExtra(Intent.EXTRA_TEXT,draft.getText().toString()))));
 }
 private interface Job{void run(String server,String key)throws Exception;}
 private void perform(Job task){
  String server=host.getText().toString().trim(),key=token.getText().toString().trim();
  if(!server.matches("https://[A-Za-z0-9.-]+(:[0-9]{1,5})?")||key.isEmpty()){message.setText(t("Enter your HTTPS server and key.","Masukkan alamat HTTPS dan kunci."));return;}
  prefs.edit().putString("host",server).apply();busy(true);message.setText(t("Connecting…","Menghubungkan…"));
  queue.execute(()->{
   try{task.run(server,key);}
   catch(Exception e){ui.post(()->message.setText(t("Request failed. Check connection and key.","Periksa koneksi dan kunci.")));}
   finally{ui.post(()->busy(false));}
  });
 }
 private void busy(boolean value){
  host.setEnabled(!value);token.setEnabled(!value);draft.setEnabled(!value);
  for(Button b:controls)b.setEnabled(!value);
  for(int i=0;i<records.getChildCount();i++)records.getChildAt(i).setEnabled(!value);
 }
 private void submit(){
  final String prompt=draft.getText().toString().trim();
  if(prompt.isEmpty()){draft.setError(t("Enter a task","Masukkan tugas"));return;}
  perform((server,key)->{
   String request=server+"\n"+prompt;
   String rid=request.equals(prefs.getString("last",""))?prefs.getString("rid",""):UUID.randomUUID().toString();
   if(!prefs.edit().putString("last",request).putString("rid",rid).commit())throw new IOException();
   JSONObject body=new JSONObject().put("requestId",rid).put("prompt",prompt);
   String task=new JSONObject(fetch(server,key,"tasks",body)).getString("id");
   prefs.edit().remove("last").remove("rid").apply();
   ui.post(()->{draft.setText("");message.setText(t("Submitted","Terkirim"));});
   detail(server,key,task);
  });
 }
 private void showList(JSONArray list){
  ui.post(()->{
   records.removeAllViews();message.setText(t("Tasks","Tugas")+" · "+list.length());
   for(int i=0;i<list.length();i++){
    JSONObject row=list.optJSONObject(i);if(row==null)continue;
    records.addView(button(row.optString("state")+" · "+shorten(row.optString("prompt")),v->perform((s,k)->detail(s,k,row.getString("id")))));
   }
  });
 }
 private static String shorten(String s){return s.length()>64?s.substring(0,64)+"…":s;}
 private void detail(String s,String k,String task)throws Exception{
  String path="tasks/"+UUID.fromString(task);
  JSONObject row=new JSONObject(fetch(s,k,path,null));String status=row.getString("state");
  JSONArray files=row.getJSONArray("files");
  ui.post(()->{
   records.removeAllViews();message.setText(status+" · "+row.optString("detail"));
   records.addView(text(shorten(row.optString("prompt")),18));
   for(int i=0;i<files.length();i++){
    JSONObject f=files.optJSONObject(i);if(f==null)continue;
    records.addView(button(t("Save ","Simpan ")+f.optString("name"),v->{
     artifact=f.optString("id");
     startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(f.optString("mime")).putExtra(Intent.EXTRA_TITLE,f.optString("name")),8);
    }));
   }
   records.addView(button(t("Revise","Revisi"),v->draft.setText(row.optString("prompt"))));
   if(Arrays.asList("queued","planning","running","validating","paused").contains(status)){
    records.addView(button(t("Cancel task","Batalkan tugas"),v->perform((server,key)->{fetch(server,key,path+"/cancel",new JSONObject());detail(server,key,task);})));
   }
  });
 }
 @Override protected void onActivityResult(int code,int result,Intent data){
  super.onActivityResult(code,result,data);
  if(code!=8||result!=RESULT_OK||data==null||artifact==null)return;
  Uri dest=data.getData();if(dest==null||!"content".equals(dest.getScheme()))return;
  String fileId=artifact;
  perform((server,key)->{
   byte[] bytes=call(server,key,"artifacts/"+UUID.fromString(fileId),null);
   try(OutputStream stream=getContentResolver().openOutputStream(dest)){stream.write(bytes);}
   ui.post(()->message.setText(t("Saved","Tersimpan")));
  });
 }
 private static String fetch(String s,String k,String p,JSONObject j)throws Exception{return new String(call(s,k,p,j),"UTF-8");}
 private static byte[] call(String server,String key,String path,JSONObject body)throws Exception{
  HttpsURLConnection c=(HttpsURLConnection)new URL(server+"/api/v1/"+path).openConnection();
  c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(20000);
  c.setRequestProperty("Authorization","Bearer "+key);c.setRequestProperty("Content-Type","application/json");
  try{
   if(body!=null){c.setDoOutput(true);try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes("UTF-8"));}}
   if(c.getResponseCode()/100!=2)throw new IOException();
   try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
    byte[] b=new byte[16384];int n;
    while((n=in.read(b))>=0){if(n+out.size()>16000000)throw new IOException();out.write(b,0,n);}
    return out.toByteArray();
   }
  }finally{c.disconnect();}
 }
 @Override protected void onPause(){prefs.edit().putString("draft",draft.getText().toString()).apply();super.onPause();}
 @Override protected void onDestroy(){queue.shutdownNow();super.onDestroy();}
}
