using System;
using System.Speech.Recognition;
using System.Windows.Forms;

// Windows desktop speech recognizers operate locally. One press captures one utterance.
sealed class Dictation : IDisposable
{
    readonly Form host;
    readonly Action<string,string> publish;
    SpeechRecognitionEngine engine;
    int generation;
    public Dictation(Form form,Action<string,string> result){host=form;publish=result;}
    public void Start(string language)
    {
        Cancel();
        int id=generation;
        try{
            RecognizerInfo chosen=null;
            foreach(var candidate in SpeechRecognitionEngine.InstalledRecognizers()){
                if(candidate.Culture.Name==language){chosen=candidate;break;}
                if(chosen==null || candidate.Culture.TwoLetterISOLanguageName==language.Split('-')[0]) chosen=candidate;
            }
            if(chosen==null){publish("missing","");return;}
            engine=new SpeechRecognitionEngine(chosen);
            engine.LoadGrammar(new DictationGrammar());
            engine.InitialSilenceTimeout=TimeSpan.FromSeconds(9);
            engine.EndSilenceTimeout=TimeSpan.FromMilliseconds(1250);
            engine.EndSilenceTimeoutAmbiguous=TimeSpan.FromMilliseconds(1850);
            engine.SetInputToDefaultAudioDevice();
            engine.RecognizeCompleted+=(s,e)=>{
                string text="",status="empty";
                if(e.Error!=null) status="error";
                else if(!e.Cancelled && e.Result!=null){
                    text=e.Result.Text;
                    if(text.Length!=0) status="result";
                }
                try{host.BeginInvoke((Action)(()=>{
                    if(id!=generation || host.IsDisposed) return;
                    Cancel();publish(status,text);
                }));}catch(InvalidOperationException){}
            };
            engine.RecognizeAsync(RecognizeMode.Single);
            publish("listening",chosen.Culture.Name);
        }catch{Cancel();publish("error","");}
    }
    public void Stop(){
        if(engine==null)return;
        try{engine.RecognizeAsyncStop();}catch{Cancel();publish("empty","");}
    }
    public void Cancel(){
        generation++;
        var old=engine;
        engine=null;
        if(old!=null){
            try{old.RecognizeAsyncCancel();}catch{}
            try{old.Dispose();}catch{}
        }
    }
    public void Dispose(){Cancel();}
}
