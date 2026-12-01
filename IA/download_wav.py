import urllib.request
import ssl

url = "https://freetestdata.com/wp-content/uploads/2021/09/Free_Test_Data_100KB_WAV.wav"
file_path = "default_speaker.wav"

try:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    
    print(f"Downloading from {url}...")
    with urllib.request.urlopen(url, context=ctx) as response, open(file_path, 'wb') as out_file:
        data = response.read()
        out_file.write(data)
    print("Download successful!")
except Exception as e:
    print(f"Failed to download: {e}")
