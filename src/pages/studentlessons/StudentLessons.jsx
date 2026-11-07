import React ,{useState,useMemo,useEffect}from 'react'
import { useLocation } from 'react-router-dom'
import axios from 'axios'
export default function StudentLessons() {
    const [token,setToken]=useState('')
    const [student,setStudent]=useState('')
    const [fullData,setData]=useState([]) 
    const [pausedClass,setPausedClass]=useState([])
    const [lessons,setLessons]=useState([])
    const [activelesson,setActiveLesson]=useState('')
    const [mathlessonactive,setMathLessonActive]=useState(false)
    const [codinglessonactive,setCodingLessonActive]=useState(true)
    const [searchvalue,setSearchValue]=useState('')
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
    function handleResume(lesson){
      if(student && lesson){
        const id=student
        const url =`https://api.codingscholar.com/resumeClasses/${id}`
        axios.post(url,lesson)
        .then(res=>{
          GetStudentLessons()
          alert(res.data.message)
        })
        .catch(error=>console.log(error))
      }
    }
    function getPausedClass(){
      if(student){
       
        const id=student
        const url =`https://api.codingscholar.com/getstudentPausedLessons/${id}`
        axios.get(url)
        .then(res=>{
         
          const data=res.data
          data.map(item=>{

            setPausedClass(item.last_class_Attended)
            console.log('laladeedde',item)
          })
          
        })
        .catch(error=>console.log(error))
      }
    }
    function GetStudentLessons(){
        if(student){
          const id=student
          const url =`https://api.codingscholar.com/getstudentLessons/${id}`
          axios.get(url)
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
      function GetGroupClassMyLessons(){
        if(student){
          const id=student
          const url =`https://api.codingscholar.com/studentGroupLesson/${id}`
          axios.get(url)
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
      function getcodingLessons() {
        if (fullData.length>0) {
          const codingLessons = fullData
            .filter(lesson => lesson.lessonType === 'coding')
            .map(lesson => {
              const now = new Date(lesson.date_time);
              const time = now.toLocaleTimeString();
              const date = now.toLocaleDateString();
              return { ...lesson, time, date };
            })
            // .sort((a, b) => a.lesson.lesson_number - b.lesson.lesson_number); // Sort ascending by lesson number
      
          setLessons(codingLessons);
        }
      }
      const handlecodingLessons =()=>{
        setCodingLessonActive(true)
        setMathLessonActive(false)
        getcodingLessons()
      }
      const handleMathLessons=()=>{
        setCodingLessonActive(false)
        setMathLessonActive(true)
        getMathsLessons()
      }
      function getMathsLessons() {
        if (fullData.length >0) {
          const mathsLessons = fullData
            .filter(lesson => lesson.lessonType === 'math')
            .map(lesson => {
              const now = new Date(lesson.date_time);
              const time = now.toLocaleTimeString();
              const date = now.toLocaleDateString();
              return { ...lesson, time, date };
            })
            // .sort((a, b) => a.lesson.lesson_number - b.lesson.lesson_number);
      
          setLessons(mathsLessons);
        }
      }
      
      const sortedlessons=lessons.sort((a,b)=>{
      
        return a.lesson.lesson_number-b.lesson.lesson_number
      })
      const filteredlessons=useMemo(()=>{
        return sortedlessons.filter((lesson)=>{
          const by_lessonnumber=lesson.lesson.lesson_number.toString().includes(searchvalue.toLowerCase())
          const by_title=lesson.lesson.title.toLowerCase().includes(searchvalue.toLowerCase())
          return  by_title || by_lessonnumber
        })
      },[searchvalue,lessons])
      
     
      const handlePause =(lesson)=>{
       
      if(student && lesson){
        const id=student
        const url =`https://api.codingscholar.com/puaseClasses/${id}`
        axios.post(url,lesson)
        .then(res=>{
          console.log(res.data)
          setLessons([])
          GetStudentLessons()
          GetGroupClassMyLessons()
        })
        .catch(error=>console.log(error))
      }

      }
      useEffect(()=>{
        if(fullData.length>0){
          const lessonTypes = fullData.map(item => item.lessonType);
        
          if (lessonTypes.includes('coding') && lessonTypes.includes('math')) {
            getcodingLessons();
            
          } else if (lessonTypes.includes('coding')) {
            getcodingLessons();
         
          } else if (lessonTypes.includes('math')) {
            getMathsLessons();
            
          }
        }
      },[fullData])
    useEffect(()=>{
    const {state}=location
    
    setStudent(state)
    },[])
    useEffect(()=>{
      GetStudentLessons()
      GetGroupClassMyLessons()
     
    },[token,student])
    useEffect(()=>{
      getPausedClass()
    },[student])
    useEffect(()=>{
        getToken()
      },[])
  return (
    <div  className='MyLessonWrapper'>
     <div className='classtypenavWrapper'>
      {fullData && fullData.some(item => item.lessonType === 'coding') && fullData.some(item => item.lessonType === 'math') && (
      <ul>
        <li onClick={handlecodingLessons} className={codinglessonactive ? 'activelesson' : ''}>coding</li>
        <li onClick={handleMathLessons} className={mathlessonactive ? 'activelesson' : ''}>mathematics</li>
      </ul>
        )}
         {filteredlessons && filteredlessons.length >0? filteredlessons.map(lesson=>{
        return(
        <div key={lesson.id} className='MyLessonContainer'>
        <div className='lessonModuleWrapper'>
          <h2>Lesson {lesson.lesson.lesson_number}</h2>
        </div>
        <div className='lessonsDetailsWrapper'>
          <h3>{lesson.lesson.title}</h3>
          <p>date:<span>{lesson.date}</span></p>
          <p>time:<span>{lesson.time?.replace(/:\d{2}(?= )/, '')}</span></p>
          <p>status:{lesson.is_completed===true?<span className='lessonStatus'>complete</span>:<span className='lessonStatus'>Incomplete</span>}</p>
          <div>
         {pausedClass===lesson.id? <button onClick={()=>handleResume(lesson)}>Resume</button>: <button onClick={()=>handlePause(lesson)}>Pause</button>}
          </div>
        </div>
      </div>
        )
      }):<div className='noLessons'>
        <p>No lesson for today</p>
        </div>}
      </div>
    </div>
  )
}
