using System;
using System.Diagnostics;
using System.Threading;

namespace DofusPocket
{
    // One key-down, one key-up. Renewals never inject input and cannot
    // restart a released key. The watchdog runs independently of the UI.
    internal sealed class MobileHold : IDisposable
    {
        readonly object gate=new object();
        readonly Func<IntPtr> foreground;
        readonly Func<int,bool,bool> send;
        readonly Stopwatch elapsed=Stopwatch.StartNew();
        readonly Timer timer;
        readonly int timeout;
        Character owner;
        string proof;
        int key;
        bool disposed;

        internal MobileHold(Func<IntPtr> foreground,Func<int,bool,bool> send,int timeout=1200)
        {
            this.foreground=foreground;
            this.send=send;
            this.timeout=timeout;
            timer=new Timer(Check,null,Timeout.Infinite,Timeout.Infinite);
        }

        internal bool Start(Character target,int vk,string ticket)
        {
            lock(gate){
                if(disposed || (vk!=87 && vk!=90) || string.IsNullOrEmpty(ticket) ||
                    !StopLocked() || foreground()!=target.Handle || !send(vk,true))return false;
                owner=target;key=vk;proof=ticket;
                elapsed.Restart();
                timer.Change(40,40);
                return true;
            }
        }

        bool Live()=>elapsed.ElapsedMilliseconds<timeout && foreground()==owner.Handle;
        void Check(object unused)
        {
            lock(gate){
                if(owner!=null && (proof==null || !Live()))StopLocked();
            }
        }
        internal bool Renew(string ticket,Func<Character,bool> ready)
        {
            lock(gate){
                if(owner==null || proof==null || proof!=ticket)return false;
                if(!Live() || !ready(owner)){StopLocked();return false;}
                elapsed.Restart();
                return true;
            }
        }

        internal bool Release(string ticket)
        {
            lock(gate)return proof!=null && proof==ticket && StopLocked();
        }
        internal bool Stop(){lock(gate)return StopLocked();}
        bool StopLocked()
        {
            if(owner==null)return true;
            proof=null;
            if(!send(key,false))return false; // retry on the next watchdog tick
            owner=null;
            timer.Change(Timeout.Infinite,Timeout.Infinite);
            return true;
        }
        public void Dispose()
        {
            lock(gate){
                if(disposed)return;
                disposed=true;
                for(int i=0;i<3 && !StopLocked();i++)Thread.Sleep(5);
                timer.Dispose();
            }
        }
    }
}
