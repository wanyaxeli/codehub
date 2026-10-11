import React ,{useState,useEffect}from 'react'
import { useLocation } from 'react-router-dom'
export default function StudentLessons() {
    const [token,setToken]=useState('')
    const [student,setStudent]=useState('')
    const [fullData,setData]=useState([]) 
    const location=useLocation()

    async function getToken(){
        try{
            const token= localStorage.getItem('token') // No need to await
            if (token){
                setToken(token);
            }
        } catch(error) {
            console.log(error);
    }
    }
    function GetStudentLessons(){
        if(token && student){
          const id=student.id
          const url =`https://api.codingscholar.com/StudentAlllessons/${id}`
          axios.get(url,{headers:{
            'Authorization':`Bearer ${token}`
          }})
          .then(res=>{
            const data =res.data
            
            // setLessons(data)
            if(Array.isArray(data) && data.length > 0){
              setData(data)
              data.forEach(lessons=>{
                const now = new Date(lessons.date_time)
                const time = now.toLocaleTimeString();
                const date=now.toLocaleDateString()
                // const{lesson}=lessons
                const newData={...lessons,...{time:time},...{date:date}}
                setLessons(pre=>([...pre,newData]))
             
              })
            }else{
              setLessons(pre=>[])
            }
          })
          .catch(error=>console.log(error))
        }
      }
    useEffect(()=>{
    const {state}=location
    console.log('state',state)
    setStudent(state)
    },[])
    useEffect(()=>{
        getToken()
      },[])
  return (
    <div>

    </div>
  )
}
