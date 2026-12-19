// SYNTH M5 Node 2.0.0. Arduino ESP32 2.0.17, ESP32-S3-PICO-1-N8R8.
// Camera wiring follows the M5Stack AtomS3R-CAM C126-CAM schematic.
#pragma once
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <Update.h>
#include <esp_partition.h>
#include <esp_wifi.h>
#include <mbedtls/sha256.h>
#if IS_CAM
#include <esp_camera.h>
#include <img_converters.h>
static const char typeId='C';
#else
#include <M5GFX.h>
static const char typeId='D';
static M5GFX panel;
#endif
struct Pairing { char magic[8],kind,id[17],psk[65],ap[17]; };
static_assert(sizeof(Pairing)==108,"pairing layout");
struct WifiCreds {char ssid[33],pw[64];};
static Pairing pairData{};
static WifiCreds saved{};
static volatile uint32_t setupHost=0;
static uint32_t absentSince,apSince,lastJoin,lastDial;
static bool haveCreds=false,provision=false,windowUsed=false,wasOnline=false;
static char apName[24];
static WiFiClientSecure linkHub;
static uint8_t ioBlock[4096];
static const char* revision="2.0.0";
static void statusPanel(const char* line,const char* extra=""){
  Serial.printf("SYNTH %s %s\n",line,extra);
#if !IS_CAM
  panel.fillScreen(0x0862); panel.setTextColor(0x7f39);panel.setTextSize(2);panel.setCursor(8,8);panel.print("SYNTH.");
  panel.fillRect(8,31,112,2,0xfbe0);panel.setCursor(8,45);panel.setTextColor(0xffff);panel.print(line);
  panel.setTextSize(1);panel.setCursor(8,79);panel.print(extra);
  panel.setTextColor(0xa576);panel.setCursor(8,106);panel.printf("ATOM S3R  %s",revision);
#endif
}
static bool loadPairing(){
  const esp_partition_t *part=esp_partition_find_first((esp_partition_type_t)0x40,(esp_partition_subtype_t)1,"synth");
  if(!part||esp_partition_read(part,0,&pairData,sizeof(pairData))!=ESP_OK)return false;
  if(memcmp(pairData.magic,"SYNTHM52",8)||pairData.kind!=typeId||pairData.id[16]||pairData.ap[16]||pairData.psk[64])return false;
  for(int i=0;i<64;i++){
    if(!isxdigit(pairData.psk[i]))return false;
    if(i<16 && (!isxdigit(pairData.id[i])||!isalnum(pairData.ap[i])))return false;
  }
  snprintf(apName,sizeof(apName),"SYNTH-%c-%.6s",typeId,pairData.id);
  return true;
}
static bool sendBytes(const uint8_t* src,size_t len){
  while(len){
    size_t written=linkHub.write(src,len>4096?4096:len);
    if(written==0||written>len)return false;
    len-=written;src+=written;yield();
  }
  return true;
}
static bool say(const char* text){return sendBytes((const uint8_t*)text,strlen(text));}
static bool readN(uint8_t* dst,size_t n,uint32_t wait=12000){
  uint32_t last=millis();
  while(n){
    int avail=linkHub.available();
    if(avail>0){
      int got=linkHub.read(dst,n<(size_t)avail?n:(size_t)avail);
      if(got<1)return false;
      dst+=got;n-=got;last=millis();
    }else{
      if(!linkHub.connected()||millis()-last>wait)return false;
      delay(3);
    }
  }
  return true;
}
#if IS_CAM
static bool cameraUp=false;
static uint32_t lastView=0;
static int currentWidth=0;
static unsigned badFrames=0;
static void cameraOff(){
  if(cameraUp)esp_camera_deinit();
  cameraUp=false;currentWidth=0;
  digitalWrite(18,HIGH);
}
static const char* cameraOn(int width){
  if(cameraUp && width==currentWidth)return nullptr;
  cameraOff();
  if(!psramFound())return "FAIL PSRAM\n";
  digitalWrite(18,LOW); // Camera rail and its physical indicator
  delay(500);
  camera_config_t c{};
  c.pin_pwdn=-1;c.pin_reset=-1;c.pin_xclk=21;c.pin_sccb_sda=12;c.pin_sccb_scl=9;
  c.pin_d0=3;c.pin_d1=42;c.pin_d2=46;c.pin_d3=48;c.pin_d4=4;c.pin_d5=17;c.pin_d6=11;c.pin_d7=13;
  c.pin_vsync=10;c.pin_href=14;c.pin_pclk=40;
  c.xclk_freq_hz=20000000;c.ledc_timer=LEDC_TIMER_0;c.ledc_channel=LEDC_CHANNEL_0;
  c.pixel_format=PIXFORMAT_RGB565;
  c.frame_size=width==640?FRAMESIZE_VGA:FRAMESIZE_QVGA;
  c.jpeg_quality=12;c.fb_count=width==640?1:2;c.fb_location=CAMERA_FB_IN_PSRAM;
  c.grab_mode=width==640?CAMERA_GRAB_WHEN_EMPTY:CAMERA_GRAB_LATEST;c.sccb_i2c_port=0;
  esp_err_t err=esp_camera_init(&c);
  if(err!=ESP_OK){Serial.printf("CAM init %x\n",(unsigned)err);digitalWrite(18,HIGH);return "FAIL INIT\n";}
  cameraUp=true;currentWidth=width;badFrames=0;
  sensor_t *s=esp_camera_sensor_get();
  if(!s||s->id.PID!=GC0308_PID){cameraOff();return "FAIL SENSOR\n";}
  delay(140);return nullptr;
}
static bool frame(int width,int quality){
  if((width!=320&&width!=640)||quality<40||quality>85)return false;
  const char* err=cameraOn(width); if(err)return say(err);
  lastView=millis();
  camera_fb_t *b=esp_camera_fb_get();
  if(!b){if(++badFrames>=2)cameraOff();return say("FAIL CAPTURE\n");}
  uint8_t *jpg=nullptr;size_t len=0;
  const bool good=frame2jpg(b,quality,&jpg,&len);
  esp_camera_fb_return(b);
  if(!good||!jpg||len<4||len>200000){free(jpg);return say("FAIL JPEG\n");}
  badFrames=0;
  char header[64];snprintf(header,sizeof(header),"J %u %d %u\n",(unsigned)len,WiFi.RSSI(),(unsigned)(millis()/1000));
  bool done=say(header)&&sendBytes(jpg,len);free(jpg);return done;
}
#else
static void cameraOff(){}
#endif
static bool receiveFirmware(unsigned size,const char* hex){
  if(size<65536||size>0x300000||strlen(hex)!=64)return false;
  cameraOff();statusPanel("UPDATE");
  if(!Update.begin(size,U_FLASH)){say("FAIL BEGIN\n");return false;}
  mbedtls_sha256_context ctx;mbedtls_sha256_init(&ctx);mbedtls_sha256_starts_ret(&ctx,0);
  bool ok=say("GO\n");unsigned remaining=size;
  while(ok&&remaining){
    size_t n=remaining>sizeof(ioBlock)?sizeof(ioBlock):remaining;
    ok=readN(ioBlock,n,20000)&&mbedtls_sha256_update_ret(&ctx,ioBlock,n)==0&&Update.write(ioBlock,n)==n;
    remaining-=n;delay(1);
  }
  uint8_t sum[32];char local[65];
  int rc=mbedtls_sha256_finish_ret(&ctx,sum);mbedtls_sha256_free(&ctx);
  for(unsigned i=0;i<32;++i)snprintf(local+2*i,3,"%02x",sum[i]);
  if(!ok||rc||strcmp(local,hex)||!Update.end(false)){
    Update.abort();say("FAIL WRITE\n");return false;
  }
  say("DONE\n");delay(700);ESP.restart();return false;
}
static bool setNetwork(unsigned n,unsigned p){
  if(n<1||n>32||p<8||p>63)return false;
  WifiCreds cfg{};
  if(!readN((uint8_t*)cfg.ssid,n)||!readN((uint8_t*)cfg.pw,p))return false;
  if(strlen(cfg.ssid)!=n||strlen(cfg.pw)!=p)return false;
  Preferences settings;
  if(!settings.begin("synth",false))return say("FAIL SAVE\n");
  bool ok=settings.putBytes("wifi",&cfg,sizeof(cfg))==sizeof(cfg);settings.end();
  memset(&cfg,0,sizeof(cfg));if(!ok)return say("FAIL SAVE\n");
  say("SAVED\n");statusPanel("SAVED");delay(800);ESP.restart();return false;
}
static void interact(IPAddress server,bool onboarding){
  linkHub.setHandshakeTimeout(7);linkHub.setPreSharedKey(pairData.id,pairData.psk);
  if(!linkHub.connect(server,37856,4500)){linkHub.stop();return;}
  char line[132];snprintf(line,sizeof(line),"HI 2 %c %s %s %d %u\n",typeId,onboarding?"PAIR":"RUN",revision,onboarding?0:WiFi.RSSI(),(unsigned)(millis()/1000));
  if(!say(line)){linkHub.stop();return;}
  statusPanel(onboarding?"PAIR":"ONLINE",onboarding?apName:WiFi.localIP().toString().c_str());
  char cmd[120];size_t pos=0;uint32_t last=millis();
  while(linkHub.connected()){
    if(!onboarding&&WiFi.status()!=WL_CONNECTED)break;
    if(onboarding&&(!setupHost||!WiFi.softAPgetStationNum()||millis()-apSince>600000))break;
#if IS_CAM
    if(cameraUp&&millis()-lastView>4500)cameraOff();
#endif
    if(millis()-last>16000)break;
    if(!linkHub.available()){delay(4);continue;}
    const int c=linkHub.read();if(c<0)break;
    if(c!='\n'){if(pos>=sizeof(cmd)-1)break;cmd[pos++]=(char)c;continue;}
    cmd[pos]='\0';pos=0;last=millis();
    unsigned a=0,b=0;char hex[65]={};
    if(!strcmp(cmd,"PING")){
      snprintf(line,sizeof(line),"OK %d %u\n",onboarding?0:WiFi.RSSI(),(unsigned)(millis()/1000));
      if(!say(line))break;
    }else if(onboarding&&sscanf(cmd,"NET %u %u",&a,&b)==2){if(!setNetwork(a,b))break;}
    else if(!onboarding&&sscanf(cmd,"UPDATE %u %64s",&a,hex)==2){if(!receiveFirmware(a,hex))break;}
#if IS_CAM
    else if(!onboarding&&sscanf(cmd,"VIEW %u %u",&a,&b)==2){if(!frame(a,b))break;}
#endif
    else break;
    last=millis();delay(1);
  }
  cameraOff();linkHub.stop();statusPanel("WAIT",onboarding?apName:"Fold Hub");
}
static void enableSetup(){
  setupHost=0;windowUsed=true;
  if(!WiFi.softAP(apName,pairData.ap,6,false,1)){statusPanel("AP ERROR");return;}
  provision=true;apSince=millis();statusPanel("SETUP",apName);
}
static void disableSetup(){
  WiFi.softAPdisconnect(true);provision=false;setupHost=0;
}
static void nodeSetup(){
  Serial.begin(115200);delay(250);
#if IS_CAM
  pinMode(18,OUTPUT);digitalWrite(18,HIGH);
#else
  panel.begin();panel.setBrightness(86);
#endif
  if(!loadPairing()){statusPanel("NO KEY","Use Hub USB");while(true)delay(1000);}
  Preferences settings;
  if(settings.begin("synth",true)){
    haveCreds=settings.getBytesLength("wifi")==sizeof(saved)&&settings.getBytes("wifi",&saved,sizeof(saved))==sizeof(saved)&&saved.ssid[0]&&saved.ssid[32]==0&&saved.pw[63]==0&&strlen(saved.pw)>=8;
    settings.end();
  }
  WiFi.persistent(false);
  WiFi.onEvent([](WiFiEvent_t e,WiFiEventInfo_t info){
    if(e==ARDUINO_EVENT_WIFI_AP_STAIPASSIGNED)setupHost=info.wifi_ap_staipassigned.ip.addr;
    if(e==ARDUINO_EVENT_WIFI_AP_STADISCONNECTED)setupHost=0;
  });
  WiFi.setHostname(apName);WiFi.mode(haveCreds?WIFI_STA:WIFI_AP);WiFi.setSleep(false);
  absentSince=millis();lastDial=millis()-3000;
  if(!haveCreds)enableSetup();
  else{
    statusPanel("WLAN",apName);
    WiFi.setAutoReconnect(true);WiFi.begin(saved.ssid,saved.pw);lastJoin=millis();
  }
}
static void nodeLoop(){
  const bool online=haveCreds&&WiFi.status()==WL_CONNECTED;
  if(online){
    if(provision)disableSetup();
    if(!wasOnline){wasOnline=true;windowUsed=false;statusPanel("HUB",WiFi.localIP().toString().c_str());}
    if(millis()-lastDial>=2200){
      IPAddress gateway=WiFi.gatewayIP();
      if((uint32_t)gateway!=0)interact(gateway,false);
      lastDial=millis();
    }
  }else{
    if(wasOnline){wasOnline=false;absentSince=millis();windowUsed=false;statusPanel("WLAN");}
    if(haveCreds&&!windowUsed&&millis()-absentSince>=60000)enableSetup();
    if(provision&&millis()-apSince>600000){disableSetup();statusPanel("TIMEOUT","Restart to pair");}
    if(provision&&setupHost){
      if(millis()-lastDial>=1700){interact(IPAddress((uint32_t)setupHost),true);lastDial=millis();}
    }else if(haveCreds&&millis()-lastJoin>=14000){WiFi.reconnect();lastJoin=millis();}
  }
  delay(20);
}
