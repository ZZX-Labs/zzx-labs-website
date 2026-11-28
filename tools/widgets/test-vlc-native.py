import importlib.util,json,sys,tempfile,subprocess,unittest
from pathlib import Path
from unittest.mock import patch,MagicMock
ROOT=Path(__file__).resolve().parents[2]
def load(name,rel):
    spec=importlib.util.spec_from_file_location(name,ROOT/rel);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
n=load('native','tools/media-gateway/vlc-native.py');g=load('gateway','tools/media-gateway/gateway.py')
def box(tag,b):return (8+len(b)).to_bytes(4,'big')+tag+b
fixture=box(b'ftyp',b'isom0000')+box(b'mdat',b'example')+box(b'moov',b'example')
class Tests(unittest.TestCase):
    def test_publish(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);s=r/'private.mkv';s.write_bytes(b'fixture');out=r/'public/videoplayer/native.mp4'
            def fake(cmd,**kw):
                self.assertEqual(cmd[2],'_worker');self.assertNotIn('shell',kw);w=Path(kw['cwd']);(w/'prepared.mp4').write_bytes(fixture);(w/'runtime.json').write_text(json.dumps(dict(engine='libvlc',engine_version='3.0.test',profile=n.PROFILE)))
            with patch.object(n.subprocess,'run',side_effect=fake):self.assertEqual(n.prepare(s,out),out)
            self.assertEqual(g.scan(r/'public')['items'][0]['engine'],'libvlc');self.assertFalse(g.allowed(Path('videoplayer/.native.mp4.zzx-vlc.json')))
            with self.assertRaises(ValueError):n.prepare(s,out)
            out.write_bytes(fixture+b'x');self.assertNotIn('engine',g.scan(r/'public')['items'][0])
    def test_failure(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);s=r/'source.mkv';s.write_bytes(b'fixture');out=r/'public/a.mp4'
            with patch.object(n.subprocess,'run',side_effect=subprocess.CalledProcessError(1,['mock'])):
                with self.assertRaises(subprocess.CalledProcessError):n.prepare(s,out)
            self.assertFalse(out.exists())
    def test_invalid(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'bad.mp4';p.write_bytes(box(b'ftyp',b'isom')+box(b'mdat',b'x'));self.assertRaises(ValueError,n.validate_mp4,p)
    def test_archive(self):
        with tempfile.TemporaryDirectory() as d:self.assertRaises(ValueError,n.watch,d,Path(d)/'public',once=True)
    def test_lifecycle(self):
        import os
        v=MagicMock();v.State.Ended='end';v.State.Error='err';i=v.Instance.return_value;p=i.media_player_new.return_value;p.play.return_value=0;p.get_state.return_value='end';m=i.media_new_path.return_value
        with tempfile.TemporaryDirectory() as d:
            old=Path.cwd()
            try:
                os.chdir(d);Path('prepared.mp4').write_bytes(fixture)
                with patch.object(n,'runtime',return_value=(v,'3.0.test')):n.native_worker(Path(d)/'test.mkv',1)
                m.add_option.assert_called_once_with(n.SOUT);p.stop.assert_called_once();p.release.assert_called_once();m.release.assert_called_once();i.release.assert_called_once()
            finally:os.chdir(old)
def integration():
    print(n.runtime()[1]);
    with tempfile.TemporaryDirectory() as d:
        r=Path(d);src=r/'fixture.mkv';out=r/'public/videoplayer/test.mp4'
        subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=160x90:r=15','-f','lavfi','-i','sine=frequency=440','-t','2','-c:v','mpeg4','-c:a','aac',str(src)],check=True);n.prepare(src,out,60)
        probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]));assert {'h264','aac'}<={x['codec_name'] for x in probe['streams']};subprocess.run(['ffmpeg','-v','error','-i',str(out),'-f','null','-'],check=True);print('PASS native libVLC transcode and decode')
if __name__=='__main__':
    if '--integration' in sys.argv:integration()
    else:unittest.main()
