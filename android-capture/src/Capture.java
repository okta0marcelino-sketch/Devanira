package com.letsngoffice.devanira.capture;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.io.OutputStream;
import java.util.*;
import static android.graphics.Color.parseColor;

public final class Capture extends Activity {
 private SharedPreferences prefs;
 private EditText draft;
 private TextView preview;
 private int text,canvas,primary,onPrimary;
 private boolean id;
 private int px(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private String t(String a,String b){return id?b:a;}
 private TextView label(String value,int size){
   TextView v=new TextView(this);v.setText(value);v.setTextColor(text);v.setTextSize(size);v.setPadding(0,px(8),0,px(8));return v;
 }
 private Button action(String value,View.OnClickListener click){
   Button b=new Button(this);b.setText(value);b.setAllCaps(false);b.setMinHeight(px(52));b.setTextSize(16);
   b.setTextColor(onPrimary);b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(primary));b.setOnClickListener(click);return b;
 }
 @Override public void onCreate(Bundle state){
   super.onCreate(state);
   prefs=getSharedPreferences("private",MODE_PRIVATE);
   id=Locale.getDefault().getLanguage().equals("id");
   boolean dark=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
   String theme=prefs.getString("theme","system"); if(!theme.equals("system"))dark=theme.equals("dark");
   canvas=parseColor(dark?"#101D18":"#F8F5ED");text=parseColor(dark?"#F8F5ED":"#101D18");
   primary=parseColor(dark?"#A8BFA8":"#103D32");onPrimary=parseColor(dark?"#101D18":"#FFFFFF");
   ScrollView scroll=new ScrollView(this); scroll.setBackgroundColor(canvas);scroll.setFillViewport(true);
   LinearLayout layout=new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL);
   scroll.addView(layout); setContentView(scroll);
   scroll.setOnApplyWindowInsetsListener((v,i)->{
      int p=Math.max(px(22),(v.getWidth()-px(620))/2);
      v.setPadding(p+i.getSystemWindowInsetLeft(),px(16)+i.getSystemWindowInsetTop(),p+i.getSystemWindowInsetRight(),px(16)+i.getSystemWindowInsetBottom());return i;
   });
   if(!dark)scroll.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
   ImageView logo=new ImageView(this);logo.setImageResource(R.drawable.fox);logo.setScaleType(ImageView.ScaleType.FIT_CENTER);layout.addView(logo,-1,px(112));
   TextView title=label("Devanira Capture",30);title.setTypeface(Typeface.SERIF);title.setGravity(Gravity.CENTER);layout.addView(title);
   layout.addView(label(t("Offline checklist","Daftar tugas luring"),21));
   layout.addView(label(t("Enter items on separate lines or separate them with commas. This draft stays on your device.","Pisahkan tugas dengan baris baru atau koma. Draf ini tersimpan di perangkat Anda."),15));
   draft=new EditText(this);draft.setTextColor(text);draft.setHintTextColor(parseColor(dark?"#BBCBC0":"#526359"));draft.setHint(t("Your tasks","Tugas Anda"));draft.setGravity(Gravity.TOP);draft.setMinLines(4);draft.setMaxLines(10);draft.setFilters(new InputFilter[]{new InputFilter.LengthFilter(8000)});
   String body=prefs.getString("draft","");
   if(state==null&&Intent.ACTION_SEND.equals(getIntent().getAction())){
      String shared=getIntent().getStringExtra(Intent.EXTRA_TEXT);
      if(shared!=null)body+=(body.isEmpty()?"":"\n")+shared;
   }
   layout.addView(draft);preview=label("",16);preview.setTextIsSelectable(true);
   draft.addTextChangedListener(new TextWatcher(){
     public void beforeTextChanged(CharSequence s,int a,int b,int c){}
     public void onTextChanged(CharSequence s,int a,int b,int c){}
     public void afterTextChanged(Editable s){
       prefs.edit().putString("draft",s.toString()).apply();
       StringBuilder out=new StringBuilder();
       Set<String> seen=new LinkedHashSet<>();
       for(String line:s.toString().split("[,;\\n]+")){
          line=line.trim();if(!line.isEmpty()&&seen.add(line))out.append("- [ ] ").append(line).append("\n");
       }
       preview.setText(out);
     }
   });
   draft.setText(body);draft.setSelection(draft.length());
   layout.addView(action(t("Save checklist as Markdown","Simpan daftar sebagai Markdown"),v->{
     if(preview.length()==0){draft.setError(t("Enter a task","Masukkan tugas"));return;}
     Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/markdown").putExtra(Intent.EXTRA_TITLE,"checklist.md");
     startActivityForResult(i,1);
   }));
   layout.addView(preview);
   Button themeButton=action(t("Theme","Tema")+" · "+theme,v->{prefs.edit().putString("theme",theme.equals("system")?"light":theme.equals("light")?"dark":"system").apply();recreate();});
   themeButton.setBackgroundTintList(android.content.res.ColorStateList.valueOf(canvas));themeButton.setTextColor(primary);layout.addView(themeButton);
 }
 @Override protected void onActivityResult(int code,int result,Intent data){
    super.onActivityResult(code,result,data);
    if(code!=1||result!=RESULT_OK||data==null||data.getData()==null||!"content".equals(data.getData().getScheme()))return;
    try(OutputStream stream=getContentResolver().openOutputStream(data.getData())){
       stream.write(preview.getText().toString().getBytes("UTF-8"));
       Toast.makeText(this,t("Saved","Tersimpan"),Toast.LENGTH_SHORT).show();
    }catch(Exception error){Toast.makeText(this,t("Save failed","Gagal menyimpan"),Toast.LENGTH_LONG).show();}
 }
}
