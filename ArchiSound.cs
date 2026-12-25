using System;
using System.IO;
using System.Media;
using System.Text;

namespace DofusPocket
{
    // Keep the stream alive throughout asynchronous playback, even while DOFUS
    // has the focus. Scale only this clip, never the Windows or game mixer.
    internal sealed class ArchiSound : IDisposable
    {
        SoundPlayer player;
        MemoryStream stream;
        int volume;

        internal static MemoryStream Clip(int percent)
        {
            byte[] data;
            using(var input=typeof(ArchiSound).Assembly.GetManifestResourceStream("DofusPocket.Archi.wav")){
                if(input==null) throw new InvalidDataException("Jingle absent.");
                using(var reader=new BinaryReader(input)) data=reader.ReadBytes((int)input.Length);
            }
            // Bundled asset uses a canonical 44-byte PCM header, signed 16-bit mono.
            if(data.Length<46 || data.Length%2!=0 || Encoding.ASCII.GetString(data,0,4)!="RIFF" ||
                Encoding.ASCII.GetString(data,8,8)!="WAVEfmt " || BitConverter.ToInt32(data,16)!=16 ||
                BitConverter.ToInt16(data,20)!=1 || BitConverter.ToInt16(data,22)!=1 ||
                BitConverter.ToInt16(data,34)!=16 || Encoding.ASCII.GetString(data,36,4)!="data" ||
                BitConverter.ToInt32(data,40)!=data.Length-44) throw new InvalidDataException("Jingle illisible.");

            int gain=Math.Min(100,Math.Max(0,percent));
            for(int i=44;i<data.Length;i+=2){
                int sample=BitConverter.ToInt16(data,i)*gain/100;
                data[i]=(byte)sample;
                data[i+1]=(byte)(sample>>8);
            }
            return new MemoryStream(data,false);
        }

        internal void Play(int percent)
        {
            if(percent<=0) return;
            if(player==null || volume!=percent){
                Dispose();
                stream=Clip(percent);
                player=new SoundPlayer(stream);
                player.Load();
                volume=percent;
            }
            player.Play();
        }

        public void Dispose()
        {
            player?.Stop();
            player?.Dispose();
            stream?.Dispose();
            player=null;
            stream=null;
        }
    }
}
