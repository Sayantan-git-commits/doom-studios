# Doom Studios ko Oracle ke free server par chalana

Film **laptop par** banti hai (Chrome ya Edge). Server sirf Studio dikhata hai, files rakhta hai aur awaaz jodta hai.

> Yeh files abhi kisi asli Oracle server par chalakar jaanchi nahi gayi hain. Pehli baar koi error aaye to uski aakhri lines dekhna.

## 1. Oracle par (aap)

1. Oracle Cloud ka **Free Tier** account banao. Home region **Mumbai** ya **Hyderabad**; yeh baad mein nahi badalta.
2. **Compute > Instances > Create instance**
   - Image: **Ubuntu 24.04**
   - Shape: **Ampere, VM.Standard.A1.Flex**, 2 OCPU, 12 GB
   - Networking: naya VCN, **public IPv4** on
   - SSH keys: **Save private key**. Yeh file kisi ko mat dena.
   - Boot volume: 100 GB
3. "Out of capacity" aaye to kuch der baad ya doosre availability domain mein dobara try karo.
4. **Networking > Virtual cloud networks > aapka VCN > Security > default security list > Add ingress rules**
   Source `0.0.0.0/0`, TCP, destination port `80`. Phir ek aur `443` ke liye.

## 2. Laptop par

`Put Doom on Oracle.bat` par double click karo.

1. **1** chuno, server ka public IP likho, key file ko window par drag karo.
2. Pehli baar yeh poochega:
   - **Web name:** Enter dabao to free naam milta hai, jaise `152-67-1-2.sslip.io`. Apna domain ho to woh likho (pehle uska A record server ke IP par lagao).
   - **Email aur password** Studio ke malik ka. Password server ki `deploy/.env` file mein rehta hai, GitHub par nahi.
3. Pehli baar mein kaafi time lagta hai, kyunki browser, voices aur models download hote hain.
4. Aakhir mein `Doom is ready: https://...` dikhega. Wahi link kholo.

**Update:** pehle badlav ko git mein commit karo, phir wahi `.bat` aur **1**. Accounts aur videos wahin rehte hain.

## 3. Backup

- Server har raat 2:30 (server ke time se) backup banata hai aur aakhri 7 rakhta hai.
- `.bat` mein **2** chuno to naya backup laptop ke `Documents\Doom backups` mein aata hai. Hafte mein ek baar kar lena: server gaya to uske backup bhi chale jaate hain.

## Dhyan rakho

- Oracle free server ko 7 din tak lagbhag khaali pade rehne par wapas le sakta hai.
- `https` zaroori hai: uske bina browser film nahi banata.
- Naye log khud account nahi bana sakte. Kholna ho to `.env` mein `DOOM_STUDIO_SIGNUPS=open`.
